import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { FiArrowRight, FiBell, FiCalendar, FiCheck, FiMail, FiRefreshCw, FiShoppingBag, FiStar } from 'react-icons/fi';
import CustomerDialog from '../../components/catalog/CustomerDialog';
import useAdminData from '../hooks/useAdminData';
import { listNotifications, markNotificationRead } from '../services/adminApi';
import { appointmentTime, displayDate } from '../utils/displayDate';
import './AdminNotifications.css';

const pageSize = 20;
const types = {
  booking: { icon: FiCalendar, path: '/admin/bookings/' },
  order: { icon: FiShoppingBag, path: '/admin/orders?order=' },
  review: { icon: FiStar, path: '/admin/reviews?review=' },
};
const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0 });
const label = value => value?.replace(/_/g, ' ');

function AlertDetails({ notification }) {
  const { type, details, payload, message } = notification;
  const reference = details?.bookingReference || payload?.bookingReference || payload?.id;
  const items = details?.items?.map(item => item.name + (item.quantity > 1 ? ' × ' + item.quantity : '')).join(', ');
  return <div className="alert-info">
    {type === 'booking' && reference && <strong>Booking #{reference}</strong>}
    {type === 'order' && payload?.id && <strong>Order #{payload.id}</strong>}
    {!details ? <p>{message}</p> : <>
      {details.name && <p>{details.name}</p>}
      {type === 'review' ? <>
        <p>{[details.targetName, details.targetType, details.rating && details.rating + '/5 stars'].filter(Boolean).join(' · ')}</p>
        {details.feedback && <p className="alert-feedback">“{details.feedback}”</p>}
      </> : <>
        <p>{items || details.serviceName || message}</p>
        {type === 'booking' && <p>{appointmentTime(details)}</p>}
        <p>{[details.total != null && money.format(details.total), details.paymentMethod === 'COD' && 'COD',
          label(details.paymentStatus)].filter(Boolean).join(' · ')}</p>
      </>}
      {details.status && <span className="alert-status">{label(details.status)}</span>}
    </>}
  </div>;
}

export default function AdminNotifications() {
  const navigate = useNavigate();
  const { key } = useLocation();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('all');
  const [limit, setLimit] = useState(pageSize);
  const [saving, setSaving] = useState(null);
  const [failure, setFailure] = useState('');
  const session = useRef(0);
  const load = useCallback(async () => {
    const result = await listNotifications(open ? { filter, limit } : { summary: true });
    return { ...result, filter: open ? filter : null };
  }, [open, filter, limit]);
  const { data, loading, error, refresh } = useAdminData(load);
  const unread = data?.unreadCount ?? 0;
  const rows = data?.filter === filter ? data.notifications || [] : [];

  const close = useCallback(() => {
    session.current++;
    setOpen(false);
    setFailure('');
    setSaving(null);
    setFilter('all');
    setLimit(pageSize);
  }, []);
  useEffect(() => {
    close();
    return () => { session.current++; };
  }, [key, close]);

  async function actOnAlert(row, destination) {
    const current = session.current;
    setSaving(row.id);
    setFailure('');
    try {
      const nextRead = destination ? true : !row.read;
      if (nextRead !== row.read) await markNotificationRead(row.id, nextRead);
      if (current !== session.current) return;
      if (destination) {
        close();
        navigate(destination);
      } else {
        await refresh();
      }
    } catch {
      if (current === session.current) setFailure('Could not update this notification. Please try again.');
    } finally {
      if (current === session.current) setSaving(null);
    }
  }

  return <>
    <button type="button" className="admin-bell" aria-haspopup="dialog" aria-expanded={open}
      aria-label={'Notifications, ' + (error ? 'count unavailable' : unread + ' unread')} onClick={() => setOpen(true)}>
      <FiBell aria-hidden="true" />
      {unread > 0 && <span className="admin-notif-badge" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
      {error && !unread && <span className="admin-notif-badge" aria-hidden="true">!</span>}
    </button>
    {open && <CustomerDialog title="Notifications" overlayClassName="admin-alert-overlay" onClose={close}>
      <div className="alert-toolbar">
        <div className="alert-filters" role="group" aria-label="Filter notifications">
          {['all', 'unread', 'read'].map(value => <button key={value} type="button" aria-pressed={filter === value}
            disabled={!!saving} onClick={() => { setFilter(value); setLimit(pageSize); setFailure(''); }}>
            {value === 'unread' ? 'Unread (' + unread + ')' : value === 'all' ? 'All' : 'Read'}
          </button>)}
        </div>
        <button type="button" className="alert-refresh" aria-label="Refresh notifications" disabled={loading || !!saving}
          onClick={() => { setFailure(''); refresh(); }}><FiRefreshCw aria-hidden="true" /></button>
      </div>
      {(error || failure) && <p className="alert-error" role="alert">{failure || 'Could not refresh notifications. Please try again.'}</p>}
      {!rows.length && !error && <p className="alert-empty" role="status">
        {loading ? 'Loading notifications…' : filter === 'unread' ? 'You’re all caught up.' : filter === 'read' ? 'No read notifications yet.' : 'No notifications yet.'}
      </p>}
      <div className="alert-feed" aria-busy={loading}>
        {rows.map(row => {
          const config = Object.prototype.hasOwnProperty.call(types, row.type) ? types[row.type] : null;
          const Icon = config?.icon || FiBell;
          const destination = config && row.payload?.id && config.path + encodeURIComponent(row.payload.id);
          return <article key={row.id} className={'alert-card' + (row.read ? '' : ' is-new')}>
            <div className="alert-heading">
              <span className={'alert-symbol alert-' + row.type}><Icon aria-hidden="true" /></span>
              <div><h3>{row.title || 'Notification'}</h3><time dateTime={row.createdAt}>{displayDate(row.createdAt)}</time></div>
              <span className="alert-state">{row.read ? 'Read' : 'Unread'}</span>
            </div>
            <AlertDetails notification={row} />
            <div className="alert-actions">
              {destination && (row.details === null ? <small>Record unavailable</small> :
                <button type="button" disabled={!!saving} onClick={() => actOnAlert(row, destination)}>
                  View {row.type} <FiArrowRight aria-hidden="true" />
                </button>)}
              <button type="button" disabled={!!saving} onClick={() => actOnAlert(row)}>
                {row.read ? <FiMail aria-hidden="true" /> : <FiCheck aria-hidden="true" />}
                {saving === row.id ? 'Saving…' : row.read ? 'Mark unread' : 'Mark read'}
              </button>
            </div>
          </article>;
        })}
        {data?.filter === filter && data.hasMore && <button type="button" className="alert-more" disabled={loading || !!saving}
          onClick={() => setLimit(current => current + pageSize)}>Show more</button>}
      </div>
    </CustomerDialog>}
  </>;
}
