import { useState } from 'react';
import CustomerDialog from '../../../components/catalog/CustomerDialog';
import AppointmentSlotForm from '../../../components/forms/AppointmentSlotForm';
import { BookingMoney } from '../../../pages/Activity/BookingActions';
import { inr } from '../../../services/bookingPayment';
import AddressDetails, { PhoneLink } from '../../components/AddressDetails';
import CustomerLink from '../../components/CustomerLink';
import { collectBookingCash, recordBookingRefund, rescheduleBooking, updateBookingStatus, updateCompensation } from '../../services/adminApi';
import { fulfillmentOf } from '../../utils/dashboardDetails';
import { appointmentTime, displayDate } from '../../utils/displayDate';

const labels = {
  pending: 'Pending', awaiting_payment: 'Awaiting prepayment', awaiting_approval: 'Awaiting approval',
  confirmed: 'Confirmed', arrived: 'Professional arrived', in_progress: 'In progress',
  completed: 'Completed', cancelled: 'Cancelled', expired: 'Expired', refund_pending: 'Refund pending',
};
const nextStep = {
  awaiting_approval: ['confirmed', 'Approve booking'], confirmed: ['arrived', 'Mark professional arrived'],
  arrived: ['in_progress', 'Start service'], in_progress: ['completed', 'Mark service completed'],
};
const legacyStatuses = ['pending', 'confirmed', 'completed', 'cancelled', 'refund_pending'];

export function BookingStatus({ status }) {
  return <span className={'booking-status booking-status-' + (status || 'pending')}>{labels[status] || status || 'Pending'}</span>;
}

function manualRefunds(booking) {
  if (booking.cancellation?.manualRefund) return [{ id: 'legacy', refundPaise: booking.cancellation.refundPaise }];
  const refunds = (booking.payments || []).filter(payment => ['manual_required', 'failed'].includes(payment.refundStatus));
  if (booking.cancellation?.cashRefundStatus === 'manual_required') refunds.push({ id: 'cash', refundPaise: booking.cancellation.cashRefundPaise });
  return refunds;
}

export default function BookingDetails({ booking: b, refresh, unavailable }) {
  const [decision, setDecision] = useState(null);
  const [moving, setMoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');
  const payout = b.compensation;
  const contact = fulfillmentOf(b);
  const ref = b.bookingReference || b.id;
  const step = nextStep[b.status];
  const canMove = ['pending', 'awaiting_approval', 'confirmed'].includes(b.status);
  const blocked = busy || unavailable;
  const showDecision = decision && decision.version === b.version && decision.before === b.status && !unavailable;

  async function run(operation) {
    if (blocked) return;
    setBusy(true);
    setError('');
    setDecision(null);
    try {
      await operation();
      setMoving(false);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save the change. Please check the booking and try again.');
    } finally {
      await refresh();
      setBusy(false);
    }
  }
  function change(status) {
    const quote = status === 'cancelled' && b.adminCancellation;
    const operation = () => quote ? updateBookingStatus(b.id, status, b.version, quote)
      : b.version === undefined ? updateBookingStatus(b.id, status) : updateBookingStatus(b.id, status, b.version);
    if (['confirmed', 'cancelled'].includes(status)) {
      const approval = status === 'confirmed';
      const verb = approval ? 'Approve' : ['awaiting_approval', 'pending'].includes(b.status) ? 'Decline' : 'Cancel';
      setDecision({ title: verb + ' this booking?', action: verb + ' booking', version: b.version, before: b.status, operation,
        message: approval ? 'This will confirm the customer’s appointment.' : quote
          ? <>Online refund · {inr(quote.refundPaise)}<br />Cash return · {inr(quote.cashRefundPaise)}<br />
            Separate compensation · {inr(quote.compensationPaise)}<br />
            <strong>Total due · {inr(quote.refundPaise + quote.cashRefundPaise + quote.compensationPaise)}</strong>
            {quote.compensationPaise > 0 && <><br />Compensation requires a separate manual transfer.</>}</>
          : 'This will cancel the appointment. Any captured online payments will be due for a refund.' });
    } else run(operation);
  }
  return <section className="booking-detail-grid" aria-label="Booking details">
    <section className="admin-card booking-panel booking-appointment">
      <div className="booking-panel-heading"><h2>Appointment</h2><BookingStatus status={b.status} /></div>
      <p className="booking-when">{appointmentTime(b)}</p>
      <ul className="booking-services">{(b.items || []).map((item, index) => <li key={item.id || index}>
        <strong>{item.name || item.id}</strong><small>{[item.duration && item.duration + ' min', 'Qty ' + (item.quantity || 1)].filter(Boolean).join(' · ')}</small>
        {item.selectedServices?.length > 0 && <span>{item.selectedServices.map(service => service.name || service).join(', ')}</span>}
      </li>)}</ul>
      {!b.items?.length && <p>{b.serviceName || 'Service not provided'}</p>}
      {b.professional?.name && <p>Professional · {b.professional.name}</p>}
      {b.notes && <p><strong>Customer notes</strong><br />{b.notes}</p>}
      <div className="booking-buttons">
        {b.prepaymentPlan ? <>
          {step && <button className="admin-btn admin-btn-primary" disabled={blocked || (b.status === 'arrived' && b.balancePaise > 0)} onClick={() => change(step[0])}>{step[1]}</button>}
          {['awaiting_approval', 'confirmed', 'arrived'].includes(b.status) && <button className="admin-btn admin-btn-danger" disabled={blocked}
            onClick={() => change('cancelled')}>{b.status === 'awaiting_approval' ? 'Decline booking' : 'Cancel booking'}</button>}
        </> : <label>Booking status <select aria-label={'Status for ' + ref} value={b.status || 'pending'} disabled={blocked} onChange={event => change(event.target.value)}>
          {b.status && !legacyStatuses.includes(b.status) && <option value={b.status} disabled>{labels[b.status] || b.status}</option>}
          {legacyStatuses.map(status => <option key={status} value={status}>{labels[status]}</option>)}
        </select></label>}
        {canMove && !moving && <button className="admin-btn admin-btn-secondary" disabled={blocked} onClick={() => setMoving(true)}>Reschedule appointment</button>}
      </div>
      {canMove && moving && <AppointmentSlotForm admin minDate={b.actions?.minDate} initialDate={(b.bookingDate || b.date) >= b.actions?.minDate ? b.bookingDate || b.date : b.actions?.minDate}
        busy={blocked} onClose={() => setMoving(false)} onSave={details => run(() => rescheduleBooking(b.id, { ...details, previousDate: b.bookingDate || b.date, previousSlot: b.slot }))} />}
      {b.lastMove?.by === 'admin' && <p>Rescheduled from {appointmentTime({ date: b.lastMove.fromDate, slot: b.lastMove.fromSlot })} by {b.lastMove.adminId}. {b.lastMove.reason}</p>}
      {error && <p role="alert" className="admin-msg-error">{error}</p>}
    </section>
    <section className="admin-card booking-panel">
      <h2>Customer &amp; visit address</h2>
      <dl><dt>Customer account</dt><dd>{b.customer?.name || 'Guest'}<br /><CustomerLink record={b} />{b.customer?.email && <><br />{b.customer.email}</>}{b.customer?.phone && <><br /><PhoneLink value={b.customer.phone} /></>}</dd>
        <dt>Visit contact</dt><dd>{contact.recipientName || 'Not provided'}<br /><PhoneLink value={contact.phone} />{contact.alternatePhone && <><br />Alternate · <PhoneLink value={contact.alternatePhone} /></>}</dd>
        <dt>Visit address</dt><dd><AddressDetails address={contact.address} source={contact.addressSource} needsConfirmation={contact.needsConfirmation} /></dd></dl>
    </section>
    <section className="admin-card booking-panel booking-payments">
      <h2>Payment &amp; refunds</h2>
      <dl className="booking-costs">
        <div><dt>Subtotal</dt><dd>{inr(100 * (b.subtotal ?? b.amount ?? 0))}</dd></div>
        <div><dt>Discount</dt><dd>{inr(100 * (b.discount || 0))}</dd></div>
        {b.convenienceChargePaise > 0 && <div><dt>Convenience charge (travel)</dt><dd>{inr(b.convenienceChargePaise)}</dd></div>}
        {!!b.deliveryFee && <div><dt>Delivery</dt><dd>{inr(100 * b.deliveryFee)}</dd></div>}
        <div><dt>Total</dt><dd>{inr(b.totalPaise ?? 100 * (b.total ?? b.amount ?? 0))}</dd></div>
      </dl>
      <BookingMoney booking={b} />
      {payout && <div className="booking-payout">
        {payout.status === 'pending' && <>
          <p>Claim this payout before paying. Wait for the booking to show it is assigned to you.</p>
          <button type="button" className="admin-btn admin-btn-primary" disabled={blocked}
            onClick={() => run(() => updateCompensation(b.id, b.version, 'claim'))}>Claim compensation payout</button>
        </>}
        {payout.status === 'claimed' && !payout.assignedToMe &&
          <p>Assigned to admin {payout.claimedBy}. Do not send another payment.</p>}
        {payout.status === 'claimed' && payout.assignedToMe && <>
          <p>Assigned to you. Verify the recipient and check for earlier transfers before sending {inr(payout.amountPaise)} by UPI or bank transfer. Only record a successful payment. This form does not send money.</p>
          <label>Transfer reference
            <input value={reference} maxLength={64} disabled={blocked} onChange={e => setReference(e.target.value)} placeholder="6–64 letters or digits" />
          </label>
          <button type="button" className="admin-btn admin-btn-primary" disabled={blocked || !/^[a-zA-Z0-9]{6,64}$/.test(reference.trim())}
            onClick={() => setDecision({ title: 'Record completed transfer?', action: 'Confirm payment record',
              version: b.version, before: b.status, message: 'Confirm that the customer received ' + inr(payout.amountPaise) + ' under reference ' + reference.trim() + '. This record cannot be edited.',
              operation: () => updateCompensation(b.id, b.version, 'settle', reference.trim()) })}>Record compensation payment</button>
        </>}
        {payout.status === 'paid' && <p>Transfer reference · {payout.reference}<br />Recorded by {payout.settledBy} · {displayDate(payout.settledAt)}</p>}
      </div>}
      {!b.prepaymentPlan && <p>{[b.paymentMethod, b.paymentStatus?.replace(/_/g, ' '), b.paymentId].filter(Boolean).join(' · ')}</p>}
      {b.payments?.map(p => <p key={p.id}>{p.kind} · {p.id} · {inr(p.amount)}</p>)}
      {b.cashReceivedBy && <p>Cash recorded by {b.cashReceivedBy} · {displayDate(b.cashReceivedAt)}</p>}
      <div className="booking-buttons">{manualRefunds(b).map(p => <button key={p.id} className="admin-btn admin-btn-secondary" disabled={blocked} onClick={() => {
        const reference = window.prompt('After returning ' + inr(p.refundPaise) + ' to the customer, enter the transaction reference.');
        if (reference) run(() => recordBookingRefund(b.id, p.id, reference));
      }}>Record manual refund of {inr(p.refundPaise)}</button>)}
      {b.status === 'arrived' && b.balancePaise > 0 && <button className="admin-btn admin-btn-primary" disabled={blocked} onClick={() => {
        if (window.confirm('Confirm receipt of ' + inr(b.balancePaise) + ' in cash from the customer?')) run(() => collectBookingCash(b.id));
      }}>Mark cash payment received · {inr(b.balancePaise)}</button>}</div>
    </section>
    {showDecision && <CustomerDialog title={decision.title} onClose={() => setDecision(null)}>
      <div className="booking-decision"><strong>#{ref}</strong><p>{appointmentTime(b)}</p><p>{decision.message}</p>
        <div className="booking-buttons"><button className="admin-btn admin-btn-secondary" onClick={() => setDecision(null)}>Go back</button>
          <button className={'admin-btn ' + (decision.action === 'Approve booking' ? 'admin-btn-primary' : 'admin-btn-danger')}
            onClick={() => run(decision.operation)}>{decision.action}</button></div>
      </div>
    </CustomerDialog>}
  </section>;
}
