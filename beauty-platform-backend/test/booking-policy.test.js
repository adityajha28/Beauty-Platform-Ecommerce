const test = require('node:test');
const assert = require('node:assert/strict');
const policy = require('../src/modules/bookings/bookingPolicy');
const b = { bookingDate: '2030-04-22', slot: '12:00 PM', status: 'confirmed', paidOnlinePaise: 9999 };
const start = Date.parse('2030-04-22T06:30:00Z');
test('admin compensation mirrors the customer fee only after confirmation and strictly inside five hours', async t => {
  const cutoff = start - 5 * policy.HOUR;
  const quote = (fields, now = cutoff + 1) => policy.cancellationQuote({ ...b, ...fields }, now, true);
  assert.equal(quote({}, cutoff).compensationPaise, 0);
  assert.equal(quote({}).compensationPaise, 9999);
  assert.equal(quote({ paidOnlinePaise: 0 }).compensationPaise, 0);
  assert.equal(quote({ paidOnlinePaise: 0, paidCashPaise: 7500 }).compensationPaise, 7500);
  assert.deepEqual(quote({ status: 'arrived', paidCashPaise: 5000 }), {
    cancellationFeePaise: 0, refundPaise: 9999, cashRefundPaise: 5000, compensationPaise: 10000 });
  for (const status of ['pending', 'awaiting_approval', 'awaiting_payment', 'completed', 'cancelled']) {
    assert.equal(quote({ status }).compensationPaise, 0);
  }
  const lifecycle = require('../src/modules/bookings/bookingLifecycle');
  t.mock.method(Date, 'now', () => cutoff + 1);
  await assert.rejects(lifecycle.adminStatus(b, 'cancelled', 'operator', quote({}, cutoff)), { statusCode: 409 });
});

test('settlement requires the claimant, current version and valid transfer reference', async () => {
  const { updateCompensation } = require('../src/modules/bookings/bookingCompensation');
  const claimed = { status: 'cancelled', version: 4, cancellation: { actorRole: 'admin' },
    compensation: { amountPaise: 7500, claimedBy: 'operator', status: 'claimed' } };
  const request = { expectedVersion: 4, action: 'settle', reference: 'UTR987654' };
  await assert.rejects(updateCompensation(claimed, 'other', request), { statusCode: 409 });
  await assert.rejects(updateCompensation(claimed, 'operator', { ...request, expectedVersion: 3 }), { statusCode: 409 });
  await assert.rejects(updateCompensation(claimed, 'operator', { ...request, reference: '' }), { statusCode: 400 });
  await assert.rejects(updateCompensation({ ...claimed, cancellation: { actorRole: 'customer' } }, 'operator', request), { statusCode: 409 });
  assert.equal(policy.presentAdmin(claimed, 'other').compensation.assignedToMe, false);
  assert.equal(policy.presentAdmin(claimed, 'operator').compensation.assignedToMe, true);
  assert.equal(policy.present(claimed).compensation.status, 'pending');
});
const options = (hours, extra = {}) => policy.customerOptions({ ...b, ...extra }, start - hours * policy.HOUR);

test('appointment policies use IST, exact cutoffs, captured money and one move', () => {
  assert.equal(policy.appointment(b.bookingDate, b.slot), start);
  assert.equal(policy.appointment(b.bookingDate, '12:00 AM'), start - 12 * policy.HOUR);
  assert.equal(options(5.01).refundPaise, 9999);
  assert.equal(options(5).refundPaise, 9999);
  assert.equal(options(5).cancellationFeePaise, 0);
  assert.equal(options(3.01).cancellationFeePaise, 9999);
  assert.equal(options(3).refundPaise, 0);
  assert.equal(options(2).canReschedule, true);
  assert.equal(options(1.99).canReschedule, false);
  assert.equal(options(5, { rescheduleCount: 1 }).canReschedule, false);
  assert.equal(options(5, { status: 'in_progress' }).canCancel, false);
  assert.equal(options(5).maxDate, '2030-04-29');
  assert.equal(policy.deposit(9999, 25), 2500);
  assert.equal(policy.deposit(9999, 100), 9999);
  for (const value of [24, 101, -1, '25', NaN]) assert.throws(() => policy.deposit(9999, value));
});
test('late cancellations deduct once from the amount received, starting one millisecond after cutoff', () => {
  const cutoff = start - 5 * policy.HOUR;
  for (const percent of [25, 50, 75, 100]) {
    const paidOnlinePaise = policy.deposit(200000, percent);
    const booking = { ...b, paidOnlinePaise };
    assert.equal(policy.customerOptions(booking, cutoff).refundPaise, paidOnlinePaise);
    for (const now of [cutoff + 1, start - 3 * policy.HOUR, start]) {
      const quote = policy.customerOptions(booking, now);
      assert.equal(quote.refundPaise, paidOnlinePaise - 10000);
      assert.equal(quote.cancellationFeePaise, 10000);
    }
  }
  assert.equal(options(1, { paidOnlinePaise: 0 }).cancellationFeePaise, 0);
  assert.equal(options(1, { paidOnlinePaise: 10000 }).refundPaise, 0);
  assert.equal(options(1, { paidOnlinePaise: 10001 }).refundPaise, 1);
  assert.equal(options(1, { paidOnlinePaise: undefined, total: 150, paymentStatus: 'completed' }).refundPaise, 5000);
});

test('customer cancellation requires a valid reason, including nonblank text for Other', () => {
  for (const input of [{}, { reasonCode: 'toString' }, { reasonCode: 'unknown' },
    ...[undefined, 12, '  ', 'x'.repeat(301)].map(reason => ({ reasonCode: 'other', reason }))]) {
    assert.throws(() => policy.cancellationReason(input), { statusCode: 400 });
  }
  assert.equal(policy.cancellationReason({ reasonCode: 'plans', reason: 'ignored' }).reason, 'Change of plans');
  assert.equal(policy.cancellationReason({ reasonCode: 'other', reason: '  Travel delay  ' }).reason, 'Travel delay');
});

test('customer cancellation commits the confirmed fee, reason and net refund jobs once', async (t) => {
  const lifecycle = require('../src/modules/bookings/bookingLifecycle');
  const client = require('../src/config/dynamoDoc');
  const send = t.mock.method(client, 'send', async () => ({}));
  t.mock.method(Date, 'now', () => start - policy.HOUR);
  const booking = { ...b, id: 'booking', prepaymentPlan: true, paidOnlinePaise: 50000,
    payments: [{ id: 'late', unapplied: true, amount: 5000, refundPaise: 5000 }, { id: 'advance', amount: 7500 }, { id: 'balance', amount: 42500 }] };
  const request = { reasonCode: 'other', reason: '  Travel delay  ', expectedRefundPaise: 40000, expectedFeePaise: 10000 };
  await assert.rejects(lifecycle.cancel(booking, 'owner', false, { ...request, expectedRefundPaise: 50000 }), { statusCode: 409 });
  await assert.rejects(lifecycle.cancel(booking, 'owner', false, { ...request, reason: '' }), { statusCode: 400 });
  assert.equal(send.mock.callCount(), 0);
  const result = await lifecycle.cancel(booking, 'owner', false, request);
  assert.equal(result.cancellation.reason, 'Travel delay');
  assert.equal(result.compensation, undefined);
  assert.equal(result.cancellation.cancellationFeePaise, 10000);
  assert.equal(result.cancellation.refundPaise, 40000);
  assert.deepEqual(result.payments.map(p => p.refundPaise), [5000, undefined, 40000]);
  const writes = send.mock.calls[0].arguments[0].input.TransactItems;
  assert.equal(writes.find(w => w.Put?.Item.id === 'booking-balance').Put.Item.amount, 400);
  assert.equal(writes.filter(w => w.Put?.Item.collection === lifecycle.REFUND_JOBS).length, 1);
  assert.equal(await lifecycle.cancel(result, 'owner', false, request), result);
  assert.equal(send.mock.callCount(), 1);
  const admin = await lifecycle.cancel(booking, 'ops', true);
  assert.equal(admin.cancellation.cancellationFeePaise, 0);
  assert.equal(admin.cancellation.refundPaise, 50000);
});

test('small advances never create a negative refund, including cash and manual returns', async (t) => {
  const lifecycle = require('../src/modules/bookings/bookingLifecycle');
  const send = t.mock.method(require('../src/config/dynamoDoc'), 'send', async () => ({}));
  t.mock.method(Date, 'now', () => start);
  const booking = { ...b, id: 'booking', prepaymentPlan: true, payments: [{ id: 'advance', amount: 9999 }] };
  const request = { reasonCode: 'timing', expectedFeePaise: 9999, expectedRefundPaise: 0 };
  const result = await lifecycle.cancel(booking, 'owner', false, request);
  assert.equal(result.cancellation.refundPaise, 0);
  assert.equal(send.mock.calls[0].arguments[0].input.TransactItems.length, 2);
  const cash = await lifecycle.cancel({ ...booking, paidCashPaise: 20000 }, 'owner', false,
    { ...request, expectedFeePaise: 10000, expectedCashRefundPaise: 19999 });
  assert.equal(cash.cancellation.cashRefundPaise, 19999);
  assert.equal(cash.cancellation.cashRefundStatus, 'manual_required');
  const small = await lifecycle.cancel({ ...booking, paidOnlinePaise: 10001, payments: [{ id: 'advance', amount: 10001 }] },
    'owner', false, { ...request, expectedFeePaise: 10000, expectedRefundPaise: 1 });
  assert.equal(small.payments[0].refundStatus, 'manual_required');
});
test('both availability listing and checkout enforce the one hour lead time', async (t) => {
  const service = require('../src/modules/bookings/bookings.service');
  const repo = require('../src/modules/bookings/bookings.repository');
  t.mock.method(repo, 'listByDate', async () => []);
  t.mock.method(repo, 'getBookingSlotSettings', async () => ({ slots: ['12:00 PM', '12:30 PM'] }));
  t.mock.method(Date, 'now', () => start - policy.HOUR + 1);
  assert.deepEqual(await service.getAvailableSlots(b.bookingDate), ['12:30 PM']);
  await assert.rejects(service.assertSlotAvailable(b.bookingDate, b.slot), { statusCode: 409 });
  Date.now.mock.mockImplementation(() => start - policy.HOUR);
  await service.assertSlotAvailable(b.bookingDate, b.slot);
});

