const { randomUUID } = require('node:crypto');
const { TransactWriteCommand } = require('@aws-sdk/lib-dynamodb');
const client = require('../../config/dynamoDoc');
const TABLES = require('../../database/tables');
const store = require('../../database/store');
const repo = require('./bookings.repository');
const policy = require('./bookingPolicy');
const gateway = require('./razorpay');
const { normalizeSlot } = require('../../utils/bookingSlotUtils');
const AppError = require('../../utils/appError');

const fail = (message, status = 409) => { throw new AppError(message, status); };
const REFUND_JOBS = 'booking-refund-jobs';
const ORDER_MAP = 'booking-payment-orders';

async function owned(id, userId) {
  const b = await repo.getById(id);
  if (!b || b.userId !== userId) fail('Booking not found', 404);
  return b;
}
// A single booking version serializes customer, admin, and provider writes across API instances.
async function save(b, changes, writes = []) {
  const next = { ...b, ...changes, version: (b.version || 0) + 1, updatedAt: new Date().toISOString() };
  const guard = b.version ? { ConditionExpression: '#v = :v', ExpressionAttributeNames: { '#v': 'version' }, ExpressionAttributeValues: { ':v': b.version } }
    : { ConditionExpression: 'attribute_not_exists(#v) AND #s = :s', ExpressionAttributeNames: { '#v': 'version', '#s': 'status' }, ExpressionAttributeValues: { ':s': b.status } };
  await client.send(new TransactWriteCommand({ TransactItems: [
    { Put: { TableName: TABLES.BOOKINGS, Item: next, ...guard } }, ...writes,
    ...require('../whatsapp/events').bookingWrites(b, next),
  ] }));
  return next;
}
function canPayBalance(b) {
  return ['confirmed', 'arrived'].includes(b.status) && b.balancePaise > 0;
}
function paymentKind(b) {
  if (b.status === 'awaiting_payment' && !policy.expired(b)) return 'advance';
  if (canPayBalance(b)) return 'balance';
  fail('This booking is not currently accepting payments');
}
async function paymentOrder(b) {
  if (!b.prepaymentPlan) fail('This booking has no online payment plan');
  const kind = paymentKind(b);
  const amount = kind === 'advance' ? b.advancePaise : b.balancePaise;
  const key = gateway.credentials().key;
  let orderId = b.paymentOrders?.[kind];
  if (!orderId) {
    const order = await gateway.request('/orders', { amount, currency: 'INR', receipt: randomUUID(), notes: { bookingId: b.id, kind } });
    if (!order.id || order.amount !== amount || order.currency !== 'INR') fail('Unexpected Razorpay order', 502);
    orderId = order.id;
    await save(b, { paymentOrders: { ...b.paymentOrders, [kind]: orderId } }, [
      { Put: { TableName: TABLES.CONTENT_ITEMS, Item: { collection: ORDER_MAP, id: orderId, bookingId: b.id, kind, amount },
        ConditionExpression: 'attribute_not_exists(id)' } },
    ]);
  }
  return { key, orderId, amount, currency: 'INR', kind };
}

function refundWrites(b, payment) {
  const history = { Put: { TableName: TABLES.REFUNDS, Item: {
    id: 'booking-' + payment.id, bookingId: b.id, userId: b.userId, type: 'booking', reason: payment.unapplied ? 'Unapplied payment' : 'Booking cancelled',
    amount: payment.refundPaise / 100, status: payment.refundStatus, createdAt: new Date().toISOString(),
  }, ConditionExpression: 'attribute_not_exists(id)' } };
  if (payment.refundStatus === 'manual_required') return [history];
  return [history, { Put: { TableName: TABLES.CONTENT_ITEMS, Item: { collection: REFUND_JOBS, id: payment.id, bookingId: b.id },
    ConditionExpression: 'attribute_not_exists(id)' } }];
}
async function capture(payment) {
  // Checkout verification and webhooks commonly arrive together. Reread the
  // winning transaction before deciding whether the charge still applies.
  for (let attempt = 0; ; attempt++) {
    try { return await applyCapture(payment); }
    catch (err) {
      if (err.name !== 'TransactionCanceledException' || attempt >= 3) throw err;
      await new Promise((done) => setTimeout(done, 20 * (attempt + 1)));
    }
  }
}
async function applyCapture(payment) {
  if (payment?.status !== 'captured' || !payment.order_id) fail('Payment capture is pending. Check your booking again shortly.');
  const mapping = await store.get(TABLES.CONTENT_ITEMS, { collection: ORDER_MAP, id: payment.order_id });
  if (!mapping) return null; // Another application may share this Razorpay account.
  if (payment.amount !== mapping.amount || payment.currency !== 'INR') fail('Payment does not match the booking order', 400);
  const b = await repo.getById(mapping.bookingId);
  if (!b) fail('Booking missing for captured payment', 503);
  if (b.payments.some((p) => p.id === payment.id)) return b;
  const advance = mapping.kind === 'advance';
  let applicable = advance ? b.status === 'awaiting_payment' && !policy.expired(b) : canPayBalance(b) && b.balancePaise === payment.amount;
  const writes = [];
  if (advance && applicable) {
    const state = await require('../commerce/commerce.service').activity(b.userId, 'service');
    applicable = !b.welcomeLimit || state.count < b.welcomeLimit;
    if (applicable) {
      writes.push({ Put: { TableName: TABLES.PLATFORM_SETTINGS, Item: { settingKey: state.settingKey, value: state.count + 1 },
        ConditionExpression: state.record ? '#v = :v' : 'attribute_not_exists(settingKey)',
        ...(state.record ? { ExpressionAttributeNames: { '#v': 'value' }, ExpressionAttributeValues: { ':v': state.count } } : {}) } });
      writes.push({ Put: { TableName: TABLES.BOOKING_LOCKS, Item: { slotKey: b.date + '#' + b.slot, bookingId: b.id },
        ConditionExpression: 'bookingId = :id AND holdUntil > :now', ExpressionAttributeValues: { ':id': b.id, ':now': Date.now() } } });
      writes.push({ Put: { TableName: TABLES.NOTIFICATIONS, Item: { id: 'submitted-' + b.id, type: 'booking', title: 'Booking awaiting approval', message: b.serviceName, payload: { id: b.id, bookingReference: b.bookingReference }, read: false, createdAt: new Date().toISOString() } } });
    }
  }
  const receipt = { id: payment.id, orderId: payment.order_id, kind: mapping.kind, amount: payment.amount, at: new Date().toISOString() };
  if (!applicable) {
    // A delayed payment can arrive after a hold expires or cash is collected. Return it in full.
    Object.assign(receipt, { unapplied: true, refundPaise: payment.amount, refundStatus: 'queued' });
    writes.push(...refundWrites(b, receipt));
    if (advance && b.status === 'awaiting_payment' && !policy.expired(b)) writes.push(policy.releaseLock(b));
    return save(b, { ...(advance && b.status === 'awaiting_payment' ? { status: 'cancelled', balancePaise: 0 } : {}),
      payments: [...b.payments, receipt] }, writes);
  }
  const balancePaise = b.balancePaise - payment.amount;
  return save(b, { payments: [...b.payments, receipt], paidOnlinePaise: b.paidOnlinePaise + payment.amount, balancePaise,
    paymentStatus: balancePaise ? 'partially_paid' : 'completed',
    ...(advance ? { status: 'awaiting_approval', submittedAt: receipt.at } : {}) }, writes);
}
async function verify(b, result) {
  const orderId = result.razorpay_order_id;
  if (!orderId || !Object.values(b.paymentOrders || {}).includes(orderId) || !/^pay_[a-zA-Z0-9]+$/.test(result.razorpay_payment_id)) fail('Unknown checkout payment', 400);
  if (!gateway.validSignature(orderId + '|' + result.razorpay_payment_id, result.razorpay_signature, gateway.credentials().secret)) fail('Invalid payment signature', 400);
  const payment = await gateway.request('/payments/' + result.razorpay_payment_id);
  if (payment.id !== result.razorpay_payment_id || payment.order_id !== orderId) fail('Unexpected payment reference', 400);
  return capture(payment);
}
async function reconcile(b) {
  for (const order of Object.values(b.paymentOrders || {})) {
    if (b.payments.some((p) => p.orderId === order)) continue;
    const result = await gateway.request('/orders/' + encodeURIComponent(order) + '/payments');
    for (const p of result.items || []) if (p.order_id === order && p.status === 'captured') await capture(p);
  }
  return repo.getById(b.id);
}
async function cancel(b, actor, admin = false, request = {}) {
  if (b.status === 'cancelled') return b;
  const now = Date.now();
  const options = policy.customerOptions(b, now);
  const draft = b.status === 'awaiting_payment';
  if (!options.canCancel && !draft) fail('This booking cannot be cancelled');
  const reason = admin ? {} : policy.cancellationReason(request);
  const { refundPaise, cashRefundPaise, cancellationFeePaise, compensationPaise } = admin ? policy.cancellationQuote(b, now, true) : options;
  if (admin && request.expectedQuote !== undefined) {
    const quote = request.expectedQuote;
    if (quote?.refundPaise !== refundPaise || quote.cashRefundPaise !== cashRefundPaise || quote.compensationPaise !== compensationPaise) {
      fail('The refund or compensation changed. Review the updated amounts and confirm again.');
    }
  }
  if (!admin && (request.expectedRefundPaise !== refundPaise ||
      (request.expectedCashRefundPaise ?? 0) !== cashRefundPaise ||
      (request.expectedFeePaise ?? 0) !== cancellationFeePaise)) {
    fail('The refund amount changed. Review the updated amounts and confirm again.');
  }
  const writes = draft && policy.expired(b, now) ? [] : [policy.releaseLock(b)];
  let feeRemaining = cancellationFeePaise;
  let allocated = 0;
  const payments = (b.payments || []).map((p) => {
    if (p.unapplied) return p;
    const deduction = Math.min(feeRemaining, p.amount);
    feeRemaining -= deduction;
    const amount = p.amount - deduction;
    if (!amount) return p;
    allocated += amount;
    const entry = { ...p, refundPaise: amount, refundStatus: amount < 100 ? 'manual_required' : 'queued' };
    writes.push(...refundWrites(b, entry));
    return entry;
  });
  if (b.prepaymentPlan && allocated !== refundPaise) fail('Payment records do not match the refund. Please contact support.');
  if (!b.prepaymentPlan && refundPaise) writes.push({ Put: { TableName: TABLES.REFUNDS, Item: {
    id: 'cancel-' + b.id, bookingId: b.id, userId: b.userId, type: 'booking', amount: refundPaise / 100,
    status: 'pending', reason: 'Legacy booking cancellation', createdAt: new Date().toISOString() } } });
  if (cashRefundPaise) writes.push({ Put: { TableName: TABLES.REFUNDS, Item: {
    id: 'cash-return-' + b.id, bookingId: b.id, userId: b.userId, type: 'booking', amount: cashRefundPaise / 100,
    status: 'manual_required', reason: 'Return cash collected before service', createdAt: new Date().toISOString() } } });
  // Commit the obligation with cancellation. It must never enter Razorpay's refund queue.
  return save(b, { status: 'cancelled', balancePaise: 0, payments,
    ...(compensationPaise > 0 ? { compensation: { amountPaise: compensationPaise, status: 'pending' } } : {}),
    cancellation: {
    ...(cashRefundPaise ? { cashRefundPaise, cashRefundStatus: 'manual_required' } : {}),
    actor, actorRole: admin ? 'admin' : 'customer', at: new Date(now).toISOString(), ...reason,
    cancellationFeePaise, refundPaise,
    ...(!b.prepaymentPlan && refundPaise ? { manualRefund: true } : {}) } }, writes);
}
async function reschedule(b, body, adminId) {
  const options = policy.customerOptions(b);
  if (adminId) {
    if (!['pending', 'awaiting_approval', 'confirmed'].includes(b.status)) fail('Only appointments awaiting approval or confirmed for a visit can be moved');
    if (body.previousDate !== undefined && (body.previousDate !== (b.bookingDate || b.date) || body.previousSlot !== b.slot)) fail('The appointment has changed. Refresh before rescheduling.');
    if (body.reason !== undefined && (typeof body.reason !== 'string' || body.reason.length > 300)) fail('Provide a reason of up to 300 characters', 400);
  } else {
    if (b.rescheduleCount) fail('This appointment has already been rescheduled once');
    if (!options.canReschedule) fail('Rescheduling closes two hours before your appointment');
  }
  const service = require('./bookings.service');
  service.assertFutureDate(body.date);
  if (!adminId && body.date > options.maxDate) fail('Choose an appointment within the next seven days', 400);
  const slot = normalizeSlot(body.slot);
  if (body.date === b.bookingDate && slot === b.slot) fail('Choose a different slot', 400);
  await service.assertBookingsOpen();
  await service.assertSlotAvailable(body.date, slot);
  return save(b, { date: body.date, bookingDate: body.date, slot,
    rescheduledAt: new Date().toISOString(), lastMove: {
      fromDate: b.bookingDate || b.date, fromSlot: b.slot, by: adminId ? 'admin' : 'customer',
      ...(adminId ? { adminId, reason: body.reason?.trim() || '' } : {}) },
    ...(adminId ? {} : { rescheduleCount: (b.rescheduleCount || 0) + 1 }) },
    [policy.releaseLock(b), policy.slotLock(body.date, slot, b.id)]);
}
async function adminStatus(b, status, adminId, expectedQuote) {
  if (b.status === status) return b;
  if (status === 'cancelled') return cancel(b, adminId, true, { expectedQuote });
  const next = { awaiting_approval: 'confirmed', confirmed: 'arrived', arrived: 'in_progress', in_progress: 'completed' };
  if (!next[b.status] || next[b.status] !== status) fail('Invalid appointment transition');
  if (status === 'in_progress' && b.balancePaise !== 0) fail('Collect the outstanding balance before starting the service');
  return save(b, { status, [status + 'At']: new Date().toISOString(), [status + 'By']: adminId });
}
async function chooseCash(b) {
  if (!b.prepaymentPlan || !['awaiting_approval', 'confirmed', 'arrived'].includes(b.status) || !(b.balancePaise > 0)) {
    fail('Cash on arrival requires a submitted appointment with a remaining balance');
  }
  if (b.balancePaymentPreference === 'cash') return b;
  return save(b, { balancePaymentPreference: 'cash' });
}
async function recordCash(b, adminId, start = false) {
  if (b.cashReceivedBy && b.balancePaise === 0) return b;
  if (!b.prepaymentPlan || b.status !== 'arrived' || !(b.balancePaise > 0)) fail('Cash collection requires arrival and an outstanding balance');
  const now = new Date().toISOString();
  return save(b, { paidCashPaise: b.balancePaise, balancePaise: 0, cashReceivedBy: adminId, cashReceivedAt: now,
    paymentStatus: 'completed', ...(start ? { status: 'in_progress', in_progressAt: now, in_progressBy: adminId } : {}) });
}
module.exports = { owned, save, paymentOrder, capture, verify, reconcile, cancel, reschedule, adminStatus, chooseCash, recordCash, REFUND_JOBS };

