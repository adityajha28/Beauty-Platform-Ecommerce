const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const lifecycle = require('../../src/modules/bookings/bookingLifecycle');
const refunds = require('../../src/modules/bookings/bookingRefunds');
const gateway = require('../../src/modules/bookings/razorpay');
const policy = require('../../src/modules/bookings/bookingPolicy');

module.exports = async function paymentFlow(winner, { bookings, store, TABLES, base, headers, jwt }) {
  // Only replace Razorpay's network boundary. Exercise Express auth, raw webhook bytes,
  // optimistic versions, slot locks, coupon counters and the persistent refund queue.
  const original = gateway.request;
  const payments = new Map();
  const orders = new Map();
  const refundIds = new Map();
  gateway.request = async (path, body, options) => {
    if (path === '/orders') {
      const order = { ...body, id: 'order_test' + orders.size };
      orders.set(order.id, order); return order;
    }
    if (path.endsWith('/refund')) {
      const payment = path.split('/')[2];
      assert.equal(options['X-Refund-Idempotency'], 'booking-' + payment);
      const refund = { payment_id: payment, amount: body.amount, id: 'rfnd_' + payment, status: 'pending' };
      refundIds.set(refund.id, refund); return refund;
    }
    if (path.startsWith('/refunds/')) return { ...refundIds.get(path.split('/')[2]), status: 'processed' };
    const payment = payments.get(path.split('/')[2]);
    assert.ok(payment, 'unexpected gateway request ' + path);
    return payment;
  };
  const post = (url, body, h = headers) => fetch(base + url, { method: 'POST', headers: h, body: JSON.stringify(body) });
  const token = (userId, role) => ({ ...headers, Authorization: 'Bearer ' + jwt.sign({ userId, role }, process.env.JWT_SECRET) });
  const hmac = (value, secret) => createHmac('sha256', secret).update(value).digest('hex');
  async function makeOrder(id) {
    const res = await post('/bookings/' + id + '/payment-order', {});
    assert.equal(res.status, 200);
    const order = await res.json();
    const p = { id: 'pay_test' + payments.size, order_id: order.orderId, currency: 'INR', amount: order.amount, status: 'captured' };
    payments.set(p.id, p); return p;
  }
  async function webhook(p) {
    const event = { event: 'payment.captured', payload: { payment: { entity: p } } };
    return post('/payments/razorpay/webhook', event, { 'Content-Type': 'application/json', 'x-razorpay-signature': hmac(JSON.stringify(event), process.env.RAZORPAY_WEBHOOK_SECRET) });
  }
  async function cash(id) { return post('/admin/bookings/' + id + '/cash-received', {}, token('ops', 'admin')); }
  const admin = token('ops', 'admin');
  const status = (id, value, h = admin) => fetch(base + '/admin/bookings/' + id + '/status', {
    method: 'PATCH', headers: h, body: JSON.stringify({ status: value }),
  });
  const chooseCash = (id, h) => post('/bookings/' + id + '/choose-cash', {}, h);
  const get = (id) => store.get(TABLES.BOOKINGS, { id });
  const later = (days) => policy.localDate(Date.now() + days * 86400000);
  const draft = (id, day, prepayPercent = 25) => bookings.checkoutBooking({ id, date: later(day), slot: winner.slot,
    address: { id: 'home' }, items: [{ id: 'service-1', quantity: 1 }], paymentMethod: 'RAZORPAY', prepayPercent }, winner.userId);
  try {
    assert.equal((await post('/payments/create', { method: 'COD', referenceType: 'booking' })).status, 400);
    assert.equal((await post('/bookings/checkout', { date: later(4), slot: winner.slot, paymentMethod: 'COD',
      items: [{ id: 'service-1', quantity: 1 }], address: { id: 'home' } })).status, 400);
    assert.equal(winner.status, 'awaiting_payment');
    assert.equal((await chooseCash(winner.id)).status, 409);
    assert.equal(winner.advancePaise, 9375);
    assert.equal((await post('/bookings/' + winner.id + '/cancel', {}, token('other', 'customer'))).status, 404);
    assert.equal((await post('/bookings/' + winner.id + '/reschedule', {}, token('ops', 'admin'))).status, 403);
    const p = await makeOrder(winner.id);
    const proof = { razorpay_order_id: p.order_id, razorpay_payment_id: p.id, razorpay_signature: '0'.repeat(64) };
    const verification = () => post('/bookings/' + winner.id + '/verify-payment', proof);
    assert.equal((await verification()).status, 400);
    proof.razorpay_signature = hmac(p.order_id + '|' + p.id, process.env.RAZORPAY_KEY_SECRET);
    assert.equal((await verification()).status, 200);
    assert.equal((await webhook(p)).status, 200);
    assert.equal((await get(winner.id)).payments.length, 1);
    assert.equal((await get(winner.id)).balancePaise, 28125);
    const move = (date) => post('/bookings/' + winner.id + '/reschedule', { date, slot: winner.slot });
    assert.equal((await move(later(8))).status, 400);
    await draft('reserved-slot', 5);
    assert.equal((await move(later(5))).status, 409);
    assert.ok(await store.get(TABLES.BOOKING_LOCKS, { slotKey: winner.date + '#' + winner.slot }));
    assert.equal((await move(later(6))).status, 200);
    assert.equal((await move(later(7))).status, 409);
    const adminMove = (date, h = admin) => post('/admin/bookings/' + winner.id + '/reschedule', { date, slot: winner.slot, reason: 'Staff availability' }, h);
    assert.equal((await adminMove(later(9), headers)).status, 403);
    assert.equal((await adminMove(later(5))).status, 409);
    assert.equal((await adminMove(later(9))).status, 200);
    const moved = await get(winner.id);
    assert.equal(moved.rescheduleCount, 1);
    assert.equal(moved.lastMove.fromDate, later(6));
    assert.equal(moved.lastMove.reason, 'Staff availability');
    assert.equal(moved.status, 'awaiting_approval');
    assert.equal(moved.balancePaise, 28125);
    assert.equal(await store.get(TABLES.BOOKING_LOCKS, { slotKey: later(6) + '#' + winner.slot }), undefined);
    assert.equal((await post('/bookings/' + winner.id + '/cancel', { expectedRefundPaise: 9375 })).status, 400);
    const cancelled = await post('/bookings/' + winner.id + '/cancel', { expectedRefundPaise: 9375, reasonCode: 'plans' });
    assert.equal(cancelled.status, 200);
    assert.equal((await get(winner.id)).cancellation.refundPaise, 9375);
    const dashboard = await fetch(base + '/admin/bookings', { headers: admin }).then(r => r.json());
    assert.equal(dashboard.bookings.find(b => b.id === winner.id).cancellation.reason, 'Change of plans');
    const job = await store.get(TABLES.CONTENT_ITEMS, { collection: lifecycle.REFUND_JOBS, id: p.id });
    await refunds.processJob(job); await refunds.processJob(job);
    assert.equal((await get(winner.id)).payments[0].refundStatus, 'processed');
    const history = await fetch(base + '/refunds/user', { headers }).then((r) => r.json());
    assert.ok(history.refunds.some((entry) => entry.bookingId === winner.id && entry.status === 'processed' && entry.amount === 93.75));
    assert.equal(await store.get(TABLES.CONTENT_ITEMS, { collection: lifecycle.REFUND_JOBS, id: p.id }), undefined);

    for (const [kind, day, percent] of [['online', 3, 50], ['cash', 4, 25], ['full', 7, 100]]) {
      const b = await draft('balance-' + kind, day, percent);
      assert.equal((await webhook(await makeOrder(b.id))).status, 200);
      assert.equal((await get(b.id)).status, 'awaiting_approval');
      assert.equal((await get(b.id)).confirmedAt, undefined);
      assert.equal((await status(b.id, 'confirmed', headers)).status, 403);
      assert.equal((await status(b.id, 'arrived')).status, 409);
      assert.equal((await post('/bookings/' + b.id + '/payment-order', {})).status, 409);
      assert.equal((await status(b.id, 'confirmed')).status, 200);
      assert.equal((await get(b.id)).confirmedBy, 'ops');
      if (kind === 'cash') {
        assert.equal((await chooseCash(b.id, token('other', 'customer'))).status, 404);
        assert.equal((await chooseCash(b.id)).status, 200);
        const selected = await get(b.id);
        assert.equal(selected.balancePaymentPreference, 'cash');
        assert.equal(selected.paidCashPaise, 0);
        assert.equal(selected.balancePaise, b.totalPaise - b.advancePaise);
        assert.equal(selected.paymentStatus, 'partially_paid');
        assert.deepEqual(selected.paymentOrders.balance, undefined);
        assert.equal((await chooseCash(b.id)).status, 200);
        assert.equal((await get(b.id)).version, selected.version);
      }
      if (kind === 'full') assert.equal((await chooseCash(b.id)).status, 409);
      if (kind === 'online') {
        assert.equal((await webhook(await makeOrder(b.id))).status, 200);
        assert.equal((await get(b.id)).balancePaise, 0);
      }
      await bookings.updateBookingStatus(b.id, 'arrived', 'ops');
      if (kind === 'cash') {
        await assert.rejects(bookings.updateBookingStatus(b.id, 'in_progress', 'ops'), { statusCode: 409 });
        const balance = await makeOrder(b.id);
        if (kind === 'cash') {
          assert.equal((await cash(b.id)).status, 200);
          assert.equal((await cash(b.id)).status, 200);
          assert.equal((await get(b.id)).paidCashPaise, balance.amount);
          assert.equal((await get(b.id)).status, 'arrived');
          assert.equal((await get(b.id)).paymentStatus, 'completed');
        }
        assert.equal((await webhook(balance)).status, 200);
        if (kind === 'cash') assert.equal((await get(b.id)).payments[1].refundPaise, balance.amount);
      }
      await bookings.updateBookingStatus(b.id, 'in_progress', 'ops');
      await bookings.updateBookingStatus(b.id, 'completed', 'ops');
      assert.equal((await get(b.id)).balancePaise, 0);
      assert.equal((await chooseCash(b.id)).status, 409);
      assert.equal((await post('/bookings/' + b.id + '/cancel', {})).status, 409);
    }
    const cashReturn = await draft('cash-return-test', 11);
    await webhook(await makeOrder(cashReturn.id));
    await status(cashReturn.id, 'confirmed');
    await status(cashReturn.id, 'arrived');
    assert.equal((await post('/admin/bookings/' + cashReturn.id + '/cash-received', {}, headers)).status, 403);
    assert.equal((await cash(cashReturn.id)).status, 200);
    assert.equal((await status(cashReturn.id, 'cancelled')).status, 200);
    const cashCancellation = (await get(cashReturn.id)).cancellation;
    assert.equal(cashCancellation.cashRefundPaise + cashCancellation.refundPaise, cashReturn.totalPaise);
    const returned = await post('/admin/bookings/' + cashReturn.id + '/manual-refund', { paymentId: 'cash', reference: 'cash receipt 123' }, admin);
    assert.equal(returned.status, 200);
    assert.equal((await get(cashReturn.id)).cancellation.cashRefundStatus, 'processed');
    const declined = await draft('declined-by-admin', 10);
    assert.equal((await status(declined.id, 'confirmed')).status, 409);
    const advance = await makeOrder(declined.id);
    await webhook(advance);
    assert.equal((await status(declined.id, 'cancelled')).status, 200);
    assert.equal((await status(declined.id, 'cancelled')).status, 200);
    const rejected = await get(declined.id);
    assert.equal(rejected.cancellation.cancellationFeePaise, 0);
    assert.equal(rejected.cancellation.actorRole, 'admin');
    const fullRefundJob = await store.get(TABLES.CONTENT_ITEMS, { collection: lifecycle.REFUND_JOBS, id: advance.id });
    await refunds.processJob(fullRefundJob);
    assert.equal(refundIds.get('rfnd_' + advance.id).amount, advance.amount);
    assert.equal((await status(declined.id, 'confirmed')).status, 409);
    const settings = require('../../src/modules/settings/settings.service');
    await settings.saveBookingCharge(4950);
    const paid = await draft('paid-before-cancellation', 12);
    await settings.saveBookingCharge(0);
    assert.equal(paid.totalPaise, 54950);
    const deposit = await makeOrder(paid.id);
    await webhook(deposit);
    assert.equal((await chooseCash(paid.id)).status, 200);
    await status(paid.id, 'confirmed');
    const remaining = await makeOrder(paid.id);
    assert.equal(deposit.amount + remaining.amount, 54950);
    await webhook(remaining);
    assert.equal((await status(paid.id, 'cancelled')).status, 200);
    assert.equal((await get(paid.id)).cancellation.refundPaise, deposit.amount + remaining.amount);
    for (const payment of [deposit, remaining]) {
      await refunds.processJob(await store.get(TABLES.CONTENT_ITEMS, { collection: lifecycle.REFUND_JOBS, id: payment.id }));
      assert.equal(refundIds.get('rfnd_' + payment.id).amount, payment.amount);
    }
    // Put a paid appointment two hours away, independent of today's configured slots.
    const shortNotice = await draft('short-notice', 13, 50);
    const part = await makeOrder(shortNotice.id);
    await webhook(part);
    await status(shortNotice.id, 'confirmed');
    const visit = Date.now() + 2 * policy.HOUR;
    const date = policy.localDate(visit);
    const slot = require('../../src/utils/bookingSlotUtils').fromTimeInput(new Date(visit + 330 * 60000).toISOString().slice(11, 16));
    const before = await get(shortNotice.id);
    await lifecycle.save(before, { date, bookingDate: date, slot }, [policy.releaseLock(before), policy.slotLock(date, slot, before.id)]);
    const url = '/bookings/' + before.id;
    const { booking: { actions } } = await fetch(base + url, { headers }).then(r => r.json());
    assert.equal(actions.refundPaise, part.amount - 10000);
    assert.equal(actions.cancellationFeePaise, 10000);
    const details = { reasonCode: 'other', reason: '  Train delayed  ', expectedRefundPaise: actions.refundPaise,
      expectedFeePaise: actions.cancellationFeePaise, expectedCashRefundPaise: actions.cashRefundPaise };
    assert.equal((await post(url + '/cancel', { ...details, expectedRefundPaise: part.amount })).status, 409);
    assert.equal((await post(url + '/cancel', details)).status, 200);
    assert.equal((await post(url + '/cancel', details)).status, 200);
    assert.equal((await get(before.id)).cancellation.reason, 'Train delayed');
    assert.equal(await store.get(TABLES.BOOKING_LOCKS, { slotKey: date + '#' + slot }), undefined);
    await refunds.processJob(await store.get(TABLES.CONTENT_ITEMS, { collection: lifecycle.REFUND_JOBS, id: part.id }));
    assert.equal(refundIds.get('rfnd_' + part.id).amount, part.amount - 10000);

    const expired = await draft('expired-hold', 8);
    const late = await makeOrder(expired.id);
    const lock = { slotKey: expired.date + '#' + expired.slot, bookingId: expired.id, holdUntil: Date.now() - 1 };
    await store.put(TABLES.BOOKINGS, { ...await get(expired.id), holdUntil: lock.holdUntil });
    await store.put(TABLES.BOOKING_LOCKS, lock);
    await draft('replacement', 8);
    assert.equal((await webhook(late)).status, 200);
    assert.equal((await get(expired.id)).payments[0].refundPaise, late.amount);
    assert.equal((await store.get(TABLES.BOOKING_LOCKS, { slotKey: lock.slotKey })).bookingId, 'replacement');
  } finally { gateway.request = original; }
};

