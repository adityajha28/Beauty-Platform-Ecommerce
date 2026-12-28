import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import API from '../../services/api';
import useOperationsStatus from '../../hooks/useOperationsStatus';
import useSession from '../../auth/hooks/useSession';
import CustomerDialog from '../catalog/CustomerDialog';
import '../catalog/catalog.css';

const ReviewContext = createContext(null);
function customerIdentity(token) {
  if (!token) return null;
  try { const value = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'); return JSON.parse(atob(value.padEnd(Math.ceil(value.length / 4) * 4, '='))).userId || token; }
  catch { return token; }
}
export const useClientReviews = () => useContext(ReviewContext) || { reviews: [] };
export function ReviewsProvider({ children }) {
  const { productStoreEnabled } = useOperationsStatus();
  const { pathname, search } = useLocation();
  const enabled = !pathname.startsWith('/admin');
  const [reviews, setReviews] = useState([]);
  const [request, setRequest] = useState(null);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    try {
      const { data } = await API.get('/cms/reviews', { skipAuthRedirect: true });
      setReviews((data.items || []).filter((review) => review.status === 'approved' && review.isActive === true)); setError('');
    } catch { setReviews([]); setError('Reviews are temporarily unavailable.'); }
  }, []);
  useEffect(() => {
    if (!enabled) { setRequest(null); return; }
    refresh();
    const onFocus = () => refresh();
    window.addEventListener('focus', onFocus);
    const timer = setInterval(() => { if (document.visibilityState !== 'hidden') refresh(); }, 60000);
    return () => { window.removeEventListener('focus', onFocus); clearInterval(timer); };
  }, [enabled, refresh, productStoreEnabled]);
  useEffect(() => { setRequest(null); }, [pathname]);
  useEffect(() => {
    if (!productStoreEnabled) setRequest(prev => prev?.type === 'product' ? null : prev);
  }, [productStoreEnabled]);
  const visible = productStoreEnabled ? reviews : reviews.filter(r => r.targetType !== 'product');
  return <ReviewContext.Provider value={{ reviews: visible, openReview: setRequest, error, refresh }}>
    {children}
    {enabled && request && (productStoreEnabled || request.type === 'service') && <ReviewModal key={`${request.type}:${request.item?.id || ''}`} request={request} onClose={() => setRequest(null)} returnPath={pathname + search} />}
  </ReviewContext.Provider>;
}
export function ReviewButton({ type, item, children = 'Write a review' }) {
  const context = useContext(ReviewContext);
  const { productStoreEnabled } = useOperationsStatus();
  if (type === 'product' && !productStoreEnabled) return null;
  return <button type="button" className="catalog-secondary" onClick={(event) => { event.stopPropagation(); context?.openReview({ type, item }); }}>{children}</button>;
}
export function RatingSummary({ type, id }) {
  const { reviews = [] } = useContext(ReviewContext) || {};
  const items = reviews.filter((review) => review.targetType === type && review.targetId === id);
  return <span className="catalog-rating">{items.length ? `★ ${(items.reduce((sum, review) => sum + review.rating, 0) / items.length).toFixed(1)} · ${items.length} review${items.length > 1 ? 's' : ''}` : 'No reviews yet'}</span>;
}
export function ItemReviews({ type, item }) {
  const { reviews = [] } = useContext(ReviewContext) || {};
  const items = reviews.filter((review) => review.targetType === type && review.targetId === item.id);
  return <section className="catalog-item-reviews"><div className="catalog-section-heading"><h3>Customer reviews</h3><ReviewButton type={type} item={item} /></div>
    <RatingSummary type={type} id={item.id} />
    {items.length ? items.map((review) => <ReviewCard key={review.id} review={review} />) : <p>No published reviews for this {type} yet. Share your experience.</p>}
  </section>;
}
function ReviewCard({ review }) {
  return <article className="catalog-review-card"><div className="catalog-section-heading"><strong>{review.name}</strong><span aria-label={`${review.rating} out of 5 stars`}>{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</span></div>
    <small>{review.targetType === 'product' ? 'Product' : 'Service'} · {review.targetName}</small><p>{review.text}</p>
    {review.createdAt && <time dateTime={review.createdAt}>{new Date(review.createdAt).toLocaleDateString('en-IN')}</time>}
  </article>;
}
export function ClientReviews() {
  const { productStoreEnabled } = useOperationsStatus();
  const { reviews = [], error, refresh } = useContext(ReviewContext) || {};
  const [filter, setFilter] = useState('all');
  const [expanded, setExpanded] = useState(false);
  const list = reviews.filter((review) => !productStoreEnabled || filter === 'all' || review.targetType === filter);
  const average = reviews.length ? (reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length).toFixed(1) : null;
  return <section className="catalog-client-reviews" aria-label="Client reviews"><div className="catalog-section-heading"><div><span className="catalog-eyebrow">YOUR EXPERIENCES, IN YOUR WORDS</span><h2>Client reviews</h2><p>Beauty services{productStoreEnabled && ' and products'}, reviewed by our customers.</p></div>{average && <strong className="catalog-average">★ {average}<small>{reviews.length} published reviews</small></strong>}</div>
    <div className="catalog-toolbar">
      {productStoreEnabled && <div className="catalog-filter" aria-label="Filter reviews">{[['all', 'All reviews'], ['service', 'Services'], ['product', 'Products']].map(([value, label]) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => { setFilter(value); setExpanded(false); }}>{label}</button>)}</div>}
      <div className="catalog-actions"><ReviewButton type="service">Review a service</ReviewButton><ReviewButton type="product">Review a product</ReviewButton></div>
    </div>
    {error ? <p role="status">{error} <button type="button" className="catalog-secondary" onClick={refresh}>Retry</button></p> : list.length ? <div className="catalog-review-grid">{(expanded ? list : list.slice(0, 6)).map((review) => <ReviewCard key={review.id} review={review} />)}</div> : <p className="catalog-empty">No published reviews yet. Yours could be the first.</p>}
    {list.length > 6 && <button type="button" className="catalog-secondary" onClick={() => setExpanded(!expanded)}>{expanded ? 'Show fewer' : `Show all ${list.length} reviews`}</button>}
    <p className="catalog-moderation-note">Our team reviews each submission before it appears on the website.</p>
  </section>;
}
export function ReviewModal({ request, onClose, returnPath, appointment = false, onReviewed }) {
  const { token } = useSession('customer');
  const owner = customerIdentity(token);
  const currentOwner = useRef(owner); currentOwner.current = owner;
  const [items, setItems] = useState(request.items || (request.item ? [request.item] : []));
  const [itemId, setItemId] = useState(request.item?.id || request.items?.[0]?.id || '');
  const [rating, setRating] = useState(0);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (request.item || request.items || !token) return;
    let active = true; setLoading(true);
    API.get(`/cms/${request.type === 'product' ? 'products' : 'services'}`, { skipAuthRedirect: true }).then(({ data }) => { if (active) setItems(data.items || []); }).catch(() => { if (active) setError('We could not load the available services and products. Please close this form and try again.'); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [request.item, request.items, request.type, token]);
  useEffect(() => { setDone(false); setError(''); setText(''); setRating(0); }, [owner]);
  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (!rating || !itemId || !text.trim()) { setError('Please choose an item, select a star rating, and share a few words about your experience.'); return; }
    setBusy(true); setError('');
    try {
      await API.post('/reviews', { targetType: request.type, targetId: itemId, rating, text: text.trim() }, { authRole: 'customer' });
      if (currentOwner.current === owner) { setDone(true); onReviewed?.(); }
    } catch (err) { if (currentOwner.current === owner) setError(err.response?.data?.message || 'Could not submit your review. Your feedback is still here; please retry.'); }
    finally { setBusy(false); }
  };
  const nextVisit = appointment && <div className="appointment-next-visit">
    <p>Whenever you feel like a little more care, we’d love to see you again.</p>
    <Link to="/services" onClick={onClose}>Explore other services</Link>
  </div>;
  return <CustomerDialog title={appointment ? 'How was your treatment?' : `Review a ${request.type}`} onClose={onClose}>
    {!token ? <div className="catalog-dialog-body"><h3>Your experience matters</h3><p>Sign in with your customer account to leave a rating and written feedback.</p><Link className="catalog-primary" to={`/auth?mode=login&redirect=${encodeURIComponent(returnPath)}`} onClick={onClose}>Sign in to review</Link></div> : done ? <div className="catalog-dialog-body" role="status"><h3>Thank you for sharing</h3><p>Thank you for taking the time to share your experience. Our team will review your feedback before it appears on the website.</p>{nextVisit}<button className="catalog-primary" type="button" onClick={onClose}>Done</button></div> : <form className="catalog-review-form" onSubmit={submit}>
      {appointment && <p className="appointment-review-intro">We hope you enjoyed your time with us. If you feel like sharing, we’d love to hear what felt right and what we could do better.</p>}
      <label htmlFor="review-item">{request.type === 'product' ? 'Product' : 'Service'}</label>
      <select id="review-item" required value={itemId} onChange={(event) => setItemId(event.target.value)} disabled={loading || busy}><option value="">{loading ? 'Loading…' : 'Choose the item you experienced'}</option>{items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
      <fieldset disabled={busy}><legend>Your rating</legend><div className="catalog-star-picker">{[1, 2, 3, 4, 5].map((value) => <label key={value}><input type="radio" name="rating" value={value} checked={rating === value} onChange={() => setRating(value)} required /><span aria-hidden="true" className={value <= rating ? 'selected' : ''}>★</span><span className="catalog-sr-only">{value} {value === 1 ? 'star' : 'stars'}</span></label>)}</div>{rating > 0 && <small>{['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'][rating]}</small>}</fieldset>
      <label htmlFor="review-text">Your feedback</label><textarea id="review-text" required minLength={1} maxLength={2000} rows={5} value={text} onChange={(event) => setText(event.target.value)} placeholder="What did you like? What could we improve?" disabled={busy} /><small>{text.length}/2000 characters</small>
      <p className="catalog-moderation-note">Your profile name will appear with your review if approved. Contact details stay private.</p>
      {error && <p role="alert" className="catalog-error">{error}</p>}<button className="catalog-primary" type="submit" disabled={busy || loading}>{busy ? 'Submitting…' : 'Submit'}</button>
      {appointment && <><button className="catalog-secondary" type="button" disabled={busy} onClick={onClose}>Skip for now</button>{nextVisit}</>}
    </form>}
  </CustomerDialog>;
}
