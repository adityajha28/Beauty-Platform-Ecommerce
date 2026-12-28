import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { FiArrowLeft, FiChevronRight, FiSearch } from 'react-icons/fi';
import AdminLayout from '../../layout/AdminLayout';
import useAdminData from '../../hooks/useAdminData';
import { listBookings } from '../../services/adminApi';
import { downloadCsv } from '../../utils/csv';
import { fulfillmentOf, itemSummary, transactionColumns } from '../../utils/dashboardDetails';
import { appointmentTime, displayDate } from '../../utils/displayDate';
import BookingDetails, { BookingStatus } from './BookingDetails';
import '../../styles/admin-pages.css';
import './Bookings.css';

export default function AdminBookings() {
  const { id } = useParams();
  const { search } = useLocation();
  const [params, setParams] = useSearchParams();
  const query = params.get('q') || '';
  const term = query.trim().replace(/^#/, '').trim().toLowerCase();
  const { data, loading, error, refresh } = useAdminData(listBookings);
  const records = data || [];
  const selected = records.find(record => record.id === id);
  const outstanding = params.get('compensation') === 'pending';
  const matches = records.filter(record => (!outstanding || ['pending', 'claimed'].includes(record.compensation?.status))
    && [record.bookingReference, record.id].some(value => value?.toLowerCase().includes(term)));
  const setQuery = value => {
    const next = new URLSearchParams(params);
    if (value) next.set('q', value);
    else next.delete('q');
    setParams(next, { replace: true });
  };

  return <AdminLayout><main className="admin-page booking-desk">
    {id && <Link className="booking-back" to={'/admin/bookings' + search}><FiArrowLeft /> Back to bookings</Link>}
    <header className="admin-page-header">
      <div><h1>{id ? selected ? 'Booking #' + (selected.bookingReference || selected.id) : 'Booking details' : 'Bookings'}</h1>
        <p>{id ? selected && 'Created ' + displayDate(selected.createdAt) : 'Manage service appointments and booking requests.'}</p></div>
      <div className="admin-dashboard-actions">
        <button className="admin-btn admin-btn-secondary" onClick={refresh} disabled={loading}>Refresh</button>
        {!id && <button className="admin-btn admin-btn-primary" disabled={loading || !!error || !matches.length}
          onClick={() => downloadCsv('bookings', transactionColumns('booking'), matches)}>Export CSV</button>}
      </div>
    </header>
    {loading && <p role="status">Refreshing bookings…</p>}
    {error && <p role="alert" className="admin-msg-error">{error}</p>}
    {id ? selected
      ? <BookingDetails key={id} booking={selected} refresh={refresh} unavailable={!!error} />
      : !loading && !error && <p className="admin-card admin-card-padded">Booking not found. Return to bookings to search for another ID.</p>
      : <section className="admin-card booking-index" aria-label="Booking list">
        <div className="booking-tools">
          <label className="booking-search"><span>Search by booking ID</span><span className="booking-search-input"><FiSearch aria-hidden="true" />
            <input type="search" value={query} placeholder="Enter a booking ID or reference" onChange={event => setQuery(event.target.value)} /></span></label>
          <label><input type="checkbox" checked={outstanding} onChange={event => {
            const next = new URLSearchParams(params);
            if (event.target.checked) next.set('compensation', 'pending');
            else next.delete('compensation');
            setParams(next, { replace: true });
          }} /> Outstanding compensation</label>
          <small role="status">{matches.length} {matches.length === 1 ? 'booking' : 'bookings'}</small>
        </div>
        <div className="booking-columns booking-column-head" aria-hidden="true"><span>Booking / customer</span><span>Appointment</span><span>Status</span><span /></div>
        {matches.map(record => <Link className="booking-columns booking-row" key={record.id}
          to={'/admin/bookings/' + encodeURIComponent(record.id) + search}>
          <div><strong>#{record.bookingReference || record.id}</strong><small>{record.customer?.name || fulfillmentOf(record).recipientName || 'Guest'}</small></div>
          <div><b>{appointmentTime(record)}</b><small>{itemSummary(record) || 'Service not provided'}</small>
            {record.compensation && <small>Compensation · {record.compensation.status}</small>}
            {record.cancellation?.reason && <small className="booking-row-reason"><strong>Cancellation reason</strong> · {record.cancellation.reason}</small>}
          </div>
          <BookingStatus status={record.status} /><FiChevronRight className="booking-chevron" aria-hidden="true" />
        </Link>)}
        {!loading && !error && !matches.length && <p className="admin-empty">{query ? <>No bookings match this ID. <button className="admin-btn admin-btn-secondary" onClick={() => setQuery('')}>Clear search</button></> : outstanding ? 'No outstanding compensation.' : 'No bookings yet.'}</p>}
      </section>}
  </main></AdminLayout>;
}
