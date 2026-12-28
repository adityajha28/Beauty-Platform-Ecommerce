const { randomUUID } = require('node:crypto');
const env = require('../../config/env');
const TABLES = require('../../database/tables');
const policy = require('../bookings/bookingPolicy');

const config = env.whatsapp;
const queue = 'wa-queue-' + config.mode;
const history = 'wa-history-' + config.mode;
const dateFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
const dateLabel = date => dateFormat.format(new Date(date));
const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim();
const money = paise => (paise / 100).toFixed(2);

function jobWrite(event, due = Date.now()) {
  const id = String(due).padStart(13, '0') + '#' + randomUUID();
  return { Put: { TableName: TABLES.CONTENT_ITEMS, Item: {
    collection: queue, id, sender: env.whatsappPhoneNumberId, createdAt: Date.now(), ...event,
  } } };
}

function enabled(kind) {
  if (kind === 'reminder') return config.reminder;
  if (['issue', 'initiated', 'processed'].includes(kind)) return config.refund;
  if (['offer', 'service'].includes(kind)) return config.marketing;
  return config.booking;
}

// The caller appends these writes to the same transaction as the booking change.
function bookingWrites(previous, booking) {
  if (!booking.whatsappUpdates || !booking.userId) return [];
  const jobs = [];
  const date = booking.bookingDate || booking.date;
  const slot = booking.slot;
  const moved = previous && (date !== (previous.bookingDate || previous.date) || slot !== previous.slot);
  const changed = previous?.status !== booking.status;
  const add = (kind, extra = {}, due) => {
    if (enabled(kind)) jobs.push(jobWrite({
      kind, userId: booking.userId, bookingId: booking.id, date, slot,
      movedAt: booking.rescheduledAt || '', ...extra,
    }, due));
  };
  if (changed && booking.status === 'awaiting_approval') add('received');
  if (changed && booking.status === 'confirmed') add('confirmed');
  if (changed && booking.status === 'completed') add('completed');
  if (changed && booking.status === 'cancelled' && previous?.status !== 'awaiting_payment') add('cancelled');
  if (moved) add('rescheduled', { oldDate: previous.bookingDate || previous.date, oldSlot: previous.slot });
  if ((moved || changed) && booking.status === 'confirmed') {
    const due = policy.appointment(date, slot) - config.reminderHours * policy.HOUR;
    if (due > Date.now()) add('reminder', {}, due);
  }

  for (const payment of booking.payments || []) {
    if (!payment.refundPaise || previous?.payments?.find(p => p.id === payment.id)?.refundStatus === payment.refundStatus) continue;
    const kind = { pending: 'initiated', processed: 'processed', failed: 'issue', manual_required: 'issue' }[payment.refundStatus];
    if (kind) add(kind, { paymentId: payment.id, amount: payment.refundPaise, reference: payment.manualReference || payment.refundId });
  }
  const cancellation = booking.cancellation;
  if (cancellation?.cashRefundStatus === 'processed' && previous?.cancellation?.cashRefundStatus !== 'processed') {
    add('processed', { amount: cancellation.cashRefundPaise, reference: cancellation.cashReturn.manualReference });
  }
  if (previous?.cancellation?.manualRefund && cancellation?.manualRefund === false) {
    add('processed', { amount: cancellation.refundPaise, reference: cancellation.manualReference });
  }
  return jobs;
}

function bookingValues(job, b, name) {
  if (!b?.whatsappUpdates || b.userId !== job.userId) return null;
  const service = b.items?.map(i => i.name).filter(Boolean).join(', ') || b.serviceName || 'Service booking';
  const base = [name, b.bookingReference || b.id, clean(service).slice(0, 300)];
  if (job.amount) {
    const payment = b.payments?.find(p => p.id === job.paymentId);
    if (job.kind === 'issue' && payment?.refundStatus === 'processed') return null;
    if (job.kind === 'initiated' && payment?.refundStatus !== 'pending') return null;
    const refund = [...base, money(job.amount)];
    if (job.kind === 'issue') return refund;
    if (job.kind === 'processed') refund.push(job.reference);
    return [...refund, dateLabel(job.createdAt)];
  }

  // Old jobs must not announce an obsolete slot, even if a booking moves back.
  if (job.date !== (b.bookingDate || b.date) || job.slot !== b.slot || job.movedAt !== (b.rescheduledAt || '')) return null;
  const valid = {
    received: ['awaiting_approval'], confirmed: ['confirmed'], reminder: ['confirmed'],
    rescheduled: ['pending', 'awaiting_approval', 'confirmed'], completed: ['completed'], cancelled: ['cancelled'],
  };
  if (!valid[job.kind]?.includes(b.status)) return null;
  if (job.kind === 'reminder' && policy.appointment(job.date, job.slot) <= Date.now()) return null;
  const total = b.totalPaise ?? Math.round(b.total * 100);
  const paid = b.prepaymentPlan ? b.paidOnlinePaise + b.paidCashPaise : b.paymentStatus === 'completed' ? total : 0;
  if (job.kind === 'completed') return [...base, dateLabel(job.date), money(paid)];
  if (job.kind === 'rescheduled') base.push(dateLabel(job.oldDate), job.oldSlot);
  base.push(dateLabel(job.date), job.slot);
  if (job.kind === 'confirmed') base.push(money(total), money(paid), money(b.balancePaise ?? total - paid));
  return base;
}

module.exports = { bookingWrites, bookingValues, jobWrite, enabled, clean, queue, history };
