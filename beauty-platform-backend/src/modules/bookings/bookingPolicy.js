const AppError = require('../../utils/appError');
const { toMinutes, normalizeSlot } = require('../../utils/bookingSlotUtils');
const TABLES = require('../../database/tables');
const HOUR = 3600000;
const DAY = 24 * HOUR;
const open = new Set(['awaiting_approval', 'confirmed', 'pending', 'arrived']);
const LATE_FEE_PAISE = 10000;
const cancellationReasons = {
  plans: 'Change of plans',
  timing: 'Appointment time no longer works',
  mistake: 'Booked by mistake',
  duplicate: 'Duplicate booking',
  emergency: 'Personal emergency',
  other: 'Other',
};

function localDate(now = Date.now()) {
  return new Date(now + 330 * 60000).toISOString().slice(0, 10);
}
function appointment(date, slot) {
  const minutes = toMinutes(slot);
  return minutes === null ? NaN : Date.parse(date + 'T00:00:00+05:30') + minutes * 60000;
}
function deposit(totalPaise, percent) {
  if (!Number.isInteger(percent) || percent < 25 || percent > 100) throw new AppError('Choose a prepayment between 25% and 100%', 400);
  return Math.ceil(totalPaise * percent / 100);
}
function slotLock(date, slot, id, holdUntil) {
  return { Put: { TableName: TABLES.BOOKING_LOCKS,
    Item: { slotKey: date + '#' + normalizeSlot(slot), bookingId: id, ...(holdUntil ? { holdUntil } : {}) },
    ConditionExpression: 'attribute_not_exists(slotKey) OR holdUntil <= :now',
    ExpressionAttributeValues: { ':now': Date.now() } } };
}
function releaseLock(booking) {
  return { Delete: { TableName: TABLES.BOOKING_LOCKS, Key: { slotKey: (booking.bookingDate || booking.date) + '#' + normalizeSlot(booking.slot) },
    ConditionExpression: 'attribute_not_exists(slotKey) OR bookingId = :id', ExpressionAttributeValues: { ':id': booking.id } } };
}
function expired(b, now = Date.now()) {
  return b.status === 'awaiting_payment' && b.holdUntil <= now;
}
function cancellationReason({ reasonCode, reason }) {
  if (typeof reasonCode !== 'string' || !Object.hasOwn(cancellationReasons, reasonCode)) {
    throw new AppError('Choose a cancellation reason', 400);
  }
  if (reasonCode !== 'other') return { reasonCode, reason: cancellationReasons[reasonCode] };
  if (typeof reason !== 'string' || !reason.trim() || reason.length > 300) {
    throw new AppError('Enter a cancellation reason of up to 300 characters', 400);
  }
  return { reasonCode, reason: reason.trim() };
}

function cancellationQuote(b, now, admin = false) {
  const until = appointment(b.bookingDate || b.date, b.slot) - now;
  const online = b.paidOnlinePaise ?? (b.paymentStatus === 'completed' ? Math.round((b.total ?? b.amount ?? 0) * 100) : 0);
  const cash = b.paidCashPaise || 0;
  // One deduction per booking, from online receipts first, never from an unpaid balance.
  const lateAmount = until < 5 * HOUR ? Math.min(LATE_FEE_PAISE, online + cash) : 0;
  if (admin) return {
    cancellationFeePaise: 0, refundPaise: online, cashRefundPaise: cash,
    compensationPaise: ['confirmed', 'arrived'].includes(b.status) ? lateAmount : 0,
  };
  const cancellationFeePaise = lateAmount;
  const onlineFee = Math.min(online, cancellationFeePaise);
  return { cancellationFeePaise, refundPaise: online - onlineFee, cashRefundPaise: cash - (cancellationFeePaise - onlineFee) };
}

function customerOptions(b, now = Date.now()) {
  const until = appointment(b.bookingDate || b.date, b.slot) - now;
  return { canCancel: open.has(b.status), canReschedule: !b.rescheduleCount && ['pending', 'awaiting_approval', 'confirmed'].includes(b.status) && until >= 2 * HOUR,
    minDate: localDate(now), maxDate: localDate(now + 7 * DAY),
    ...(open.has(b.status) || b.status === 'awaiting_payment' ? { ...cancellationQuote(b, now), cancellationReasons } : {}) };
}
function checkoutFingerprint(body) {
  const lines = (Array.isArray(body.items) ? body.items : []).map((i) => [i?.id, i?.quantity, i?.packageServiceIds]);
  return require('node:crypto').createHash('sha256').update(JSON.stringify([
    body.date, normalizeSlot(body.slot), body.address?.id, body.prepayPercent, body.expectedTotalPaise,
    body.paymentMethod, body.couponCode || '', lines, body.notes || '',
    ...(body.whatsappUpdates === true ? ['whatsappUpdates'] : []),
  ])).digest('hex');
}
function sameCheckout(b, body) {
  if (b.checkoutFingerprint !== checkoutFingerprint(body)) throw new AppError('This checkout ID belongs to a different booking request. Start a new checkout.', 409);
  if (expired(b) || b.status === 'cancelled') throw new AppError('This checkout is closed. Start a new checkout.', 409);
  return b;
}
function present(b) {
  const result = { ...b, status: expired(b) ? 'expired' : b.status, actions: customerOptions(b) };
  if (b.compensation) {
    const { amountPaise, status, settledAt } = b.compensation;
    result.compensation = { amountPaise, status: status === 'paid' ? 'paid' : 'pending', settledAt };
  }
  return result;
}
function presentAdmin(b, adminId) {
  const result = present(b);
  if (open.has(b.status)) result.adminCancellation = cancellationQuote(b, Date.now(), true);
  if (b.compensation) result.compensation = { ...b.compensation, assignedToMe: b.compensation.claimedBy === adminId };
  return result;
}
module.exports = { HOUR, appointment, localDate, deposit, slotLock, releaseLock, expired, customerOptions, cancellationQuote, cancellationReason, present, checkoutFingerprint, sameCheckout };
module.exports.presentAdmin = presentAdmin;

