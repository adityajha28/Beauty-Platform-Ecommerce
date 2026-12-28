import { useState } from 'react';
import { Link } from 'react-router-dom';
import { balanceReceipt, bookingAction, inr, payBooking } from '../../services/bookingPayment';
import AppointmentPrompt from './AppointmentPrompt';
import AppointmentSlotForm from '../../components/forms/AppointmentSlotForm';

export function BookingMoney({ booking: b }) {
  return <div className="booking-money">
    {b.prepaymentPlan && <dl className="activity-totals">
      <div><dt>Payment status</dt><dd>{balanceReceipt(b)}</dd></div>
      <div><dt>Online payments applied</dt><dd>{inr(b.paidOnlinePaise)}</dd></div>
      {b.paidCashPaise > 0 && <div><dt>Cash received</dt><dd>{inr(b.paidCashPaise)}</dd></div>}
      {!['expired', 'cancelled'].includes(b.status) && <div><dt>Balance due</dt><dd>{inr(b.balancePaise)}</dd></div>}
      {b.balancePaymentPreference === 'cash' && b.balancePaise > 0 && <div><dt>Balance payment method</dt><dd>Cash on arrival</dd></div>}
    </dl>}
    {b.cancellation && <>
      {b.cancellation.reason && <p className="booking-reason"><strong>Cancellation reason</strong><br />{b.cancellation.reason}</p>}
      {b.cancellation.cancellationFeePaise != null && <p>Cancellation fee · {inr(b.cancellation.cancellationFeePaise)}</p>}
      <p>Online refund · {inr(b.cancellation.refundPaise)}
        {b.cancellation.refundPercent != null && ' (' + b.cancellation.refundPercent + '% of prepayment)'}
        {b.cancellation.manualRefund && ' · Manual processing'}</p>
    </>}
    {b.cancellation?.cashRefundPaise > 0 && <p>Cash return · {inr(b.cancellation.cashRefundPaise)} · {b.cancellation.cashRefundStatus === 'processed' ? 'Returned' : 'Awaiting manual return'}</p>}
    {b.compensation && <p><strong>Late cancellation compensation · {inr(b.compensation.amountPaise)}</strong><br />
      {b.compensation.status === 'paid' ? 'Paid separately from the refund' : 'Pending separate payment by Oraya'}
      {b.compensation.settledAt && ' · ' + new Date(b.compensation.settledAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}
    </p>}
    {b.payments?.filter((p) => p.refundPaise > 0).map((p) => <p key={p.id}>Refund {inr(p.refundPaise)} · {p.refundStatus}{p.manualReference && <small> · {p.manualReference}</small>}{p.refundId && <small> · {p.refundId}</small>}{['manual_required', 'failed'].includes(p.refundStatus) && ' · Contact support with this reference.'}</p>)}
  </div>;
}

function CancellationForm({ actions, busy, onConfirm, onClose }) {
  const [reasonCode, setReasonCode] = useState('');
  const [reason, setReason] = useState('');
  const { refundPaise, cashRefundPaise, cancellationFeePaise, cancellationReasons } = actions;
  const totalRefund = refundPaise + cashRefundPaise;
  const other = reasonCode === 'other';
  const valid = reasonCode && (!other || reason.trim());
  function submit(event) {
    event.preventDefault();
    if (!valid || busy) return;
    onConfirm({
      reasonCode, ...(other && { reason: reason.trim() }),
      expectedRefundPaise: refundPaise, expectedCashRefundPaise: cashRefundPaise, expectedFeePaise: cancellationFeePaise,
    });
  }
  if (!cancellationReasons) return <p role="alert">Refresh your booking to see the current cancellation options.</p>;
  return <form onSubmit={submit}><fieldset disabled={busy}>
    <legend>Cancel this appointment?</legend>
    <p>Cancel at least 5 hours before your appointment for a full refund. Later cancellations cost ₹100 or the amount paid, whichever is less.</p>
    <dl className="activity-totals">
      <div><dt>Amount paid</dt><dd>{inr(totalRefund + cancellationFeePaise)}</dd></div>
      <div><dt>Cancellation fee</dt><dd>{inr(cancellationFeePaise)}</dd></div>
      <div className="activity-total"><dt>Total refund</dt><dd>{inr(totalRefund)}</dd></div>
    </dl>
    {cashRefundPaise > 0 && <p>Online refund · {inr(refundPaise)}<br />Separate cash return · {inr(cashRefundPaise)}</p>}
    <label>Reason for cancellation
      <select required value={reasonCode} onChange={e => setReasonCode(e.target.value)}>
        <option value="">Choose a reason</option>
        {Object.entries(cancellationReasons).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
      </select>
    </label>
    {other && <label>Tell us why
      <textarea required rows={3} maxLength={300} value={reason} onChange={e => setReason(e.target.value)}
        placeholder="Enter your reason (up to 300 characters)" />
    </label>}
    <p>Confirming releases your appointment slot.</p>
    <button type="submit" className="catalog-primary" disabled={!valid}>Confirm cancellation</button>
    <button type="button" className="catalog-secondary" onClick={onClose}>Keep booking</button>
  </fieldset></form>;
}

export default function BookingActions({ booking: b, refresh }) {
  const [mode, setMode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const actions = b.actions || {};
  async function run(operation, success) {
    setBusy(true); setMessage('');
    try { await operation(); setMode(''); setMessage(success); }
    catch (err) { setMessage(err.response?.data?.message || err.message || 'Please retry.'); }
    finally { setBusy(false); refresh(); }
  }
  const advance = b.status === 'awaiting_payment';
  const balance = b.prepaymentPlan && ['confirmed', 'arrived'].includes(b.status) && b.balancePaise > 0;
  const awaitingApproval = b.status === 'awaiting_approval' && b.balancePaise > 0;
  const cashSelected = b.balancePaymentPreference === 'cash';
  const payOnline = () => run(() => payBooking(b), 'Payment status updated.');
  const chooseCash = () => run(() => bookingAction(b.id, 'choose-cash'), 'Cash on arrival selected.');
  const showPrompt = ['arrived', 'in_progress', 'completed'].includes(b.status);
  return <section className="activity-panel booking-actions"><h2>Manage appointment</h2>
    <BookingMoney booking={b} />
    {showPrompt && !busy && <AppointmentPrompt key={[b.userId, b.id, b.status].join(':')} booking={b} onPay={payOnline} onCash={chooseCash} />}
    {advance && <p>Complete the prepayment by {new Date(b.holdUntil).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })} IST to submit your booking for approval.</p>}
    {awaitingApproval && <p>You can select cash on arrival now, or pay the remaining balance online once our team approves your appointment.</p>}
    {b.cancellation?.actorRole === 'admin' && b.cancellation.refundPaise > 0 && <p>Our team has cancelled this appointment. Your full online payment is eligible for a refund to your original payment method. You can follow the refund status above.</p>}
    {b.status === 'expired' && <p>The payment window for this appointment has ended. <Link to="/services">Choose another appointment</Link>.</p>}
    {(balance || awaitingApproval) && (cashSelected
      ? <p>Please pay {inr(b.balancePaise)} in cash to your professional before your treatment begins. Our team will record your cash payment.</p>
      : <button className="catalog-secondary" disabled={busy} onClick={chooseCash}>Pay {inr(b.balancePaise)} in cash on arrival</button>)}
    {(advance || balance || awaitingApproval) && <button className="catalog-primary" disabled={busy || awaitingApproval} onClick={payOnline}>Pay {inr(advance ? b.advancePaise : b.balancePaise)} online</button>}
    {Object.values(b.paymentOrders || {}).some((order) => !b.payments?.some((p) => p.orderId === order)) && <button className="catalog-secondary" disabled={busy} onClick={() => run(() => bookingAction(b.id, 'check-payment'), 'Your latest payment status has been checked.')}>Already paid? Check payment</button>}
    {actions.canReschedule && <button className="catalog-secondary" disabled={busy} onClick={() => setMode('move')}>Reschedule appointment</button>}
    {b.rescheduleCount > 0 && <p>This appointment has already been rescheduled once. Please contact our team if you need further assistance.</p>}
    {(actions.canCancel || advance) && <button className="catalog-secondary" disabled={busy} onClick={() => setMode('cancel')}>Cancel booking</button>}
    {mode === 'move' && actions.canReschedule && <AppointmentSlotForm minDate={actions.minDate} maxDate={actions.maxDate} busy={busy}
      onSave={(details) => run(() => bookingAction(b.id, 'reschedule', details), 'Appointment rescheduled.')} onClose={() => setMode('')} />}
    {mode === 'cancel' && (actions.canCancel || advance) && <CancellationForm
      key={[actions.refundPaise, actions.cashRefundPaise, actions.cancellationFeePaise].join(':')}
      actions={actions} busy={busy} onClose={() => setMode('')}
      onConfirm={details => run(() => bookingAction(b.id, 'cancel', details), 'Booking cancelled.')} />}
    {message && <p role="status">{message}</p>}
  </section>;
}

