import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import API from '../../services/api';
import useSession from '../../auth/hooks/useSession';
import Navbar from '../../components/Navbar/Navbar';
import BottomNav from '../../components/BottomNav/BottomNav';
import CatalogImage from '../../components/catalog/CatalogImage';
import { ReviewButton } from '../../components/reviews/ReviewExperience';
import { CONTACT_PHONE_DISPLAY, WHATSAPP_URL } from '../../constants/brand';
import './Activity.css';
import ActivityLinks from '../../components/catalog/ActivityLinks';

import { statusLabel } from '../../utils/statusLabel';
import BookingActions from './BookingActions';
import { balanceReceipt } from '../../services/bookingPayment';

const CLOSED = new Set(['expired', 'completed', 'delivered', 'cancelled', 'refund_pending', 'refunded']);
export { statusLabel } from '../../utils/statusLabel';
const money = (value) => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const date = (value) => value && Number.isFinite(Date.parse(value)) ? new Date(value.length === 10 ? `${value}T12:00:00` : value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not scheduled';
const titleOf = (item, booking) => item.serviceName || item.items?.map((line) => line.name).join(', ') || (booking ? 'Service booking' : 'Product order');
export default function Activity({ type }) {
  const location = useLocation();
  const booking = type === 'booking'; const base = booking ? '/bookings' : '/orders';
  const { id } = useParams(); const [params] = useSearchParams(); const { token } = useSession('customer');
  const [result, setResult] = useState(null); const [error, setError] = useState(''); const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all'); const [search, setSearch] = useState(''); const [revision, setRevision] = useState(0);
  const reduced = useReducedMotion(); const refresh = useCallback(() => setRevision((value) => value + 1), []);
  useEffect(() => {
    if (!token) { setResult(null); setLoading(false); return; }
    let active = true; let pending = false;
    const load = async (silent = false) => {
      if (pending) return; pending = true; if (!silent) setLoading(true);
      try {
        const { data } = await API.get(`${base}/${id ? encodeURIComponent(id) : 'user'}`, { authRole: 'customer' });
        if (active) { setResult({ token, base, id, data }); setError(''); }
      } catch (err) { if (active) setError(err.response?.data?.message || 'Could not load your latest details. Please retry.'); }
      finally { pending = false; if (active) setLoading(false); }
    };
    load(); const onFocus = () => load(true);
    const timer = setInterval(() => { if (document.visibilityState !== 'hidden') load(true); }, 30000);
    window.addEventListener('focus', onFocus);
    return () => { active = false; clearInterval(timer); window.removeEventListener('focus', onFocus); };
  }, [base, id, token, revision]);
  const data = result?.token === token && result?.base === base && result?.id === id ? result.data : null;
  const records = [...(data?.[booking ? 'bookings' : 'orders'] || [])].sort((a,b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const item = data?.[type];
  const filtered = records.filter((item) => (filter === 'all' || (filter === 'active' ? !CLOSED.has(item.status) : CLOSED.has(item.status))) && `${item.bookingReference || ""} ${item.id} ${titleOf(item, booking)}`.toLowerCase().includes(search.toLowerCase()));
  return <><Navbar /><main className="activity-page"><ActivityLinks />
    <header className="activity-header"><div><span className="catalog-eyebrow">YOUR ORAYA EXPERIENCE</span><h1>{id ? booking ? 'Your appointment' : 'Your order' : booking ? 'Your bookings' : 'Your orders'}</h1><p>{booking ? 'Keep your appointment details, payment information, and updates close at hand.' : 'Your beauty essentials, from checkout to your doorstep.'}</p></div><button type="button" className="catalog-secondary" disabled={loading} onClick={refresh}>{loading ? 'Updating…' : 'Refresh status'}</button></header>
    {location.state?.paymentNotice && item?.status === 'awaiting_payment' && <p role="status" className="activity-receipt">{location.state.paymentNotice}</p>}
    {error && <p className="activity-error" role="alert">{error} {data && 'The details below may be out of date.'} <button type="button" onClick={refresh}>Retry</button></p>}
    {loading && !data && <div className="activity-skeleton" role="status">Loading your {booking ? 'bookings' : 'orders'}…</div>}
    {id ? <>{!loading && !item && !error && <p role="status">No {type} found.</p>}{item && <><Link className="activity-back" to={base}>← All your {booking ? 'bookings' : 'orders'}</Link>{params.get('placed') === '1' && (!item.prepaymentPlan || ['confirmed', 'awaiting_approval'].includes(item.status)) && <p className="activity-receipt" role="status">{item.status === 'awaiting_approval' ? 'Thank you. Your booking has been sent to our team for review.' : item.prepaymentPlan ? 'Your appointment has been confirmed.' : 'Your ' + (booking ? 'booking request' : 'order') + ' has been received.'} Track its latest status below.</p>}<ActivityDetails item={item} booking={booking} refresh={refresh} /></>}</> : <>
      <div className="activity-summary"><span><strong>{records.length}</strong> total {booking ? 'bookings' : 'orders'}</span><span><strong>{records.filter((record) => !CLOSED.has(record.status)).length}</strong> active</span><Link to={booking ? '/services' : '/products'}>Explore {booking ? 'services' : 'products'} ↗</Link></div>
      <div className="activity-tools"><div className="catalog-filter">{[['all','All'],['active','Active'],['closed','Past & closed']].map(([value,label]) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}</div><input type="search" aria-label={`Search ${booking ? 'bookings' : 'orders'}`} placeholder="Search by item or reference" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      <div className="activity-grid">{filtered.map((record, index) => <motion.article key={record.id} className="activity-card" initial={reduced ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index, 5) * .04 }}><div className="activity-card-top"><span>#{booking ? record.bookingReference || record.id : record.id.slice(-8).toUpperCase()}</span><Status booking={booking} status={record.status} /></div><div className="activity-card-main"><CatalogImage src={record.items?.[0]?.image} alt="" /><div><h2><Link to={`${base}/${encodeURIComponent(record.id)}`}>{titleOf(record, booking)}</Link></h2><p>{booking ? `${date(record.date || record.bookingDate)} · ${record.slot || 'Time to be confirmed'}` : `Placed ${date(record.createdAt)}`}</p><strong>{money(record.total ?? record.amount)}</strong></div></div><Link className="activity-view" to={`${base}/${encodeURIComponent(record.id)}`}>View {booking ? 'booking' : 'order'} details <span aria-hidden="true">→</span></Link></motion.article>)}</div>
      {!loading && !error && !filtered.length && <section className="activity-empty"><h2>{search || filter !== 'all' ? 'Nothing matches this view' : booking ? 'Your next moment of care awaits' : 'Your beauty shelf starts here'}</h2><p>{search || filter !== 'all' ? 'Try another search or choose All.' : `Your ${booking ? 'appointments' : 'orders'} will appear here after checkout.`}</p><Link className="catalog-primary" to={booking ? '/services' : '/products'}>Explore {booking ? 'services' : 'products'}</Link></section>}
    </>}
  </main><BottomNav /></>;
}
function Status({ status, booking }) { return <span className={`activity-status status-${status || 'pending'}`}>{statusLabel(status, booking)}</span>; }
function ActivityDetails({ item, booking, refresh }) {
  const steps = item.prepaymentPlan ? [['awaiting_payment','Prepayment'],['awaiting_approval','In review'],['confirmed','Confirmed'],['arrived','Arrived'],['in_progress','Started'],['completed','Finished']] : booking ? [['pending','Requested'],['confirmed','Confirmed'],['completed','Finished']] : [['pending','Placed'],['confirmed','Confirmed'],['processing','Preparing'],['shipped','On the way'],['delivered','Delivered']];
  const current = steps.findIndex(([value]) => value === item.status || (value === 'shipped' && item.status === 'out_for_delivery'));
  const address = item.address || item.fulfillment?.address;
  const lines = item.items || [];
  return <div className="activity-detail-layout"><div><section className="activity-panel"><div className="activity-card-top"><span>#{booking ? item.bookingReference || item.id : item.id}</span><Status booking={booking} status={item.status} /></div><h2>{titleOf(item, booking)}</h2><p className="activity-status-description">{item.status === 'awaiting_approval' ? 'Your slot is reserved while our team checks availability. Your confirmation will appear here.' : item.status === 'pending' ? 'Our team has received your request and will confirm the next step.' : item.status === 'confirmed' && booking ? 'Your appointment is confirmed. Your selected date and time are listed below.' : `Latest update: ${statusLabel(item.status, booking)}.`}</p>
    {current >= 0 && <ol className="activity-timeline" aria-label={`${booking ? 'Booking' : 'Order'} progress`}>{steps.map(([value,label],index) => <li key={value} className={index <= current ? 'reached' : ''} aria-current={index === current ? 'step' : undefined}><span>{index < current ? '✓' : index + 1}</span>{label}</li>)}</ol>}
    {booking && <div className="activity-appointment"><div><small>APPOINTMENT DATE</small><strong>{date(item.date || item.bookingDate)}</strong></div><div><small>TIME SLOT</small><strong>{item.slot || 'To be confirmed'}</strong></div></div>}
    {booking && item.lastMove?.by === 'admin' && <p>Our team rescheduled your visit from {date(item.lastMove.fromDate)} at {item.lastMove.fromSlot}.{item.lastMove.reason && ' ' + item.lastMove.reason}</p>}
    <small>Placed {date(item.createdAt)}{item.updatedAt && ` · Updated ${date(item.updatedAt)}`}. Status refreshes automatically while this page is open.</small></section>
    {booking && (item.actions || item.prepaymentPlan) && <BookingActions key={item.id} booking={item} refresh={refresh} />}
    <section className="activity-panel"><h2>{booking ? 'Your services' : 'Your items'}</h2>{lines.map((line,index) => <div className="activity-line" key={`${line.id}-${index}`}><CatalogImage src={line.image} alt="" /><div><strong>{line.name}</strong><small>Quantity: {line.quantity || 1}{line.duration ? ` · ${line.duration} mins` : ''}</small>{line.selectedServices?.map((service) => <small key={service.id}>{service.name}</small>)}{line.id && !line.id.startsWith('special-pkg') && <ReviewButton type={booking ? 'service' : 'product'} item={line}>Review this {booking ? 'service' : 'product'}</ReviewButton>}</div><span>{money((line.price ?? line.resolvedPrice ?? 0) * (line.quantity || 1))}</span></div>)}</section>

    <section className="activity-panel"><h2>{booking ? 'Visit address & contact' : 'Delivery address & contact'}</h2>{address ? <address><strong>{address.recipientName || item.customer?.name}</strong><p>{[address.line1,address.line2,address.landmark && `Landmark: ${address.landmark}`,address.city,address.state,address.pincode].filter(Boolean).join(', ')}</p><p>{address.phone || item.customer?.phone}{address.alternatePhone && ` · Alternate: ${address.alternatePhone}`}</p>{address.instructions && <p>Directions: {address.instructions}</p>}</address> : <p>No address was saved with this record. Please contact our team to confirm it.</p>}{item.notes && <p>Notes: {item.notes}</p>}{booking && item.professional?.name && <p>Beauty professional: {item.professional.name}</p>}{!booking && item.trackingNumber && <p>Tracking reference: {item.trackingNumber}</p>}</section></div>
    <aside><section className="activity-panel"><h2>Payment summary</h2><dl className="activity-totals"><div><dt>Subtotal</dt><dd>{money(item.subtotal ?? item.total)}</dd></div>{Number(item.discount) > 0 && <div><dt>Discount {item.couponCode && `(${item.couponCode})`}</dt><dd>−{money(item.discount)}</dd></div>}
      {booking && item.convenienceChargePaise > 0 && <div>
        <dt>Convenience charge (travel)</dt><dd>{money(item.convenienceChargePaise / 100)}</dd>
      </div>}
      {!booking && <div><dt>Delivery</dt><dd>{Number(item.deliveryFee) ? money(item.deliveryFee) : 'Free'}</dd></div>}<div className="activity-total"><dt>Total</dt><dd>{money(item.total ?? item.amount)}</dd></div></dl><p>{item.prepaymentPlan ? 'Online prepayment' : item.paymentMethod === 'COD' ? `Cash on ${booking ? 'visit' : 'delivery'}` : item.paymentMethod || 'Payment method not recorded'}</p><p className="activity-payment-status">{item.prepaymentPlan ? balanceReceipt(item) : item.paymentStatus === 'completed' ? 'Payment received' : item.paymentStatus === 'pending_cod' ? 'Payment due — not collected yet' : `Payment: ${(item.paymentStatus || 'pending').replace(/_/g,' ')}`}</p></section><section className="activity-panel activity-help"><span className="catalog-eyebrow">WE'RE HERE TO HELP</span><h2>Need a hand?</h2><p>Have your reference number ready when contacting our team.</p><a href={`tel:${CONTACT_PHONE_DISPLAY.replace(/[^+\d]/g,'')}`}>Call support</a><a href={WHATSAPP_URL} target="_blank" rel="noreferrer">Chat on WhatsApp ↗</a></section></aside></div>;
}
