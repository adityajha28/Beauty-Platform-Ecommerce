import { useState } from 'react';
import { FiCoffee, FiMapPin } from 'react-icons/fi';
import CustomerDialog from '../../components/catalog/CustomerDialog';
import { ReviewModal } from '../../components/reviews/ReviewExperience';
import { inr } from '../../services/bookingPayment';
import './AppointmentPrompt.css';

function reviewableServices(booking) {
  const lines = (booking.items || []).flatMap(line =>
    line.selectedServices?.length ? line.selectedServices : [line]);
  const services = lines.filter(line => line.id && !line.id.startsWith('special-pkg'));
  return Array.from(new Map(services.map(line => [line.id, line])).values());
}

export default function AppointmentPrompt({ booking, onPay, onCash }) {
  // The parent keys this component by booking and stage, so a poll preserves a
  // draft while a real stage change replaces the old prompt.
  const key = ['oraya.appointment-prompt', booking.userId || '', booking.id, booking.status].join(':');
  const [closed, setClosed] = useState(() => {
    try { return localStorage.getItem(key) === 'seen'; } catch { return false; }
  });
  const remember = () => {
    try { localStorage.setItem(key, 'seen'); } catch { /* The current view still respects dismissal. */ }
  };
  const close = () => { remember(); setClosed(true); };
  if (closed) return null;

  if (booking.status === 'completed') {
    const services = reviewableServices(booking);
    return <ReviewModal appointment request={{ type: 'service', items: services.length ? services : undefined }}
      onReviewed={remember} onClose={close} returnPath={'/bookings/' + encodeURIComponent(booking.id)} />;
  }

  const arrived = booking.status === 'arrived';
  const due = arrived && booking.prepaymentPlan && booking.balancePaise > 0;
  const Icon = arrived ? FiMapPin : FiCoffee;
  return <CustomerDialog title={arrived ? 'Your professional is here' : 'A little time for you'} onClose={close}>
    <div className="appointment-prompt">
      <div className="appointment-prompt-symbol"><Icon aria-hidden="true" /></div>
      {booking.professional?.name && <small>Your beauty professional · {booking.professional.name}</small>}
      {arrived ? <>
        {due ? <><p>Before your treatment begins, please settle the remaining balance. You can pay online or give cash to your professional.</p>
          <div className="appointment-balance"><span>Balance to pay</span><strong>{inr(booking.balancePaise)}</strong></div>
          {booking.balancePaymentPreference === 'cash' && <p>You’ve chosen cash. Your professional will record it once received.</p>}
        </> : <p>Your professional has arrived for your appointment. Take a moment to get comfortable.</p>}
      </> : <p>Your treatment is starting. Set your phone aside if you like, get comfortable, and enjoy this time for yourself.</p>}
      <div className="appointment-prompt-actions">
        {due && <>
          <button className="catalog-primary" type="button" onClick={() => { close(); onPay(); }}>Pay balance online</button>
          {booking.balancePaymentPreference !== 'cash' && <button className="catalog-secondary" type="button" onClick={() => { close(); onCash(); }}>Choose cash on arrival</button>}
        </>}
        <button type="button" className={due ? 'appointment-later' : 'catalog-primary'} onClick={close}>{due ? 'Back to appointment' : 'Got it'}</button>
      </div>
    </div>
  </CustomerDialog>;
}
