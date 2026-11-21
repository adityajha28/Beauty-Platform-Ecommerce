import { useState } from 'react';
import AdminLayout from '../layout/AdminLayout';
import { listOrders, listBookings, updateBookingStatus, markNotificationRead } from '../services/adminApi';
import cmsStorage, { KEYS } from '../../services/cmsStorage';
import useAdminData from '../hooks/useAdminData';
import AddressDetails, { PhoneLink } from './AddressDetails';
import { fulfillmentOf, itemSummary, transactionColumns } from '../utils/dashboardDetails';
import { downloadCsv } from '../utils/csv';
import '../styles/admin-pages.css';

const STATUSES = ['pending', 'confirmed', 'completed', 'cancelled', 'refund_pending'];

export default function FulfillmentDashboard({ type }) {
  const booking = type === 'booking';
  const title = booking ? 'Bookings' : 'Orders';
  const { data, loading, error, refresh } = useAdminData(booking ? listBookings : listOrders);
  const records = data || [];
  const [selectedId, setSelectedId] = useState(null);
  const [statusError, setStatusError] = useState('');
  const [updating, setUpdating] = useState(null);
  const selected = records.find((record) => record.id === selectedId);
  const selectedContact = selected && fulfillmentOf(selected);

  const open = (record) => {
    setSelectedId(record.id);
    const notification = cmsStorage.get(KEYS.adminNotifications).find((item) => item.type === type && item.payload?.id === record.id && !item.read);
    if (notification) markNotificationRead(notification.id);
  };

  const changeStatus = async (id, status) => {
    setUpdating(id);
    setStatusError('');
    try { await updateBookingStatus(id, status); await refresh(); }
    catch (err) { setStatusError(err.response?.data?.message || 'Could not update booking status. Please try again.'); }
    finally { setUpdating(null); }
  };

  return <AdminLayout><div className="admin-page">
    <header className="admin-page-header">
      <div><h1>{title}</h1><p>{booking ? 'Appointments and contact details for beauty professionals' : 'Product orders and delivery contact details'}</p></div>
      <div className="admin-dashboard-actions">
        <button type="button" className="admin-btn admin-btn-secondary" onClick={refresh} disabled={loading}>Refresh</button>
        <button type="button" className="admin-btn admin-btn-primary" disabled={loading || Boolean(error) || !records.length} onClick={() => downloadCsv(title.toLowerCase(), transactionColumns(type), records)}>Export CSV</button>
      </div>
    </header>
    {loading && <p role="status">Refreshing {title.toLowerCase()}...</p>}
    {(error || statusError) && <p role="alert" className="admin-msg-error">{error || statusError}</p>}
    <div className="admin-card admin-table-wrap"><table className="admin-table admin-fulfillment-table">
      <thead><tr><th>ID / Created</th><th>{booking ? 'Services' : 'Items'}</th><th>Customer / Recipient</th><th>Contact no.</th><th>{booking ? 'Visit address' : 'Delivery address'}</th>{booking && <th>Date / Slot</th>}<th>Total / Payment</th><th>Status</th><th>Details</th></tr></thead>
      <tbody>{records.map((record) => {
        const contact = fulfillmentOf(record);
        return <tr key={record.id}>
          <td><strong>#{record.id}</strong><small>{record.createdAt}</small></td>
          <td>{itemSummary(record) || 'Not provided'}</td>
          <td><strong>{record.customer?.name || 'Not provided'}</strong><small>Recipient: {contact.recipientName || 'Not provided'}</small>{record.customer?.email && <small>{record.customer.email}</small>}</td>
          <td><PhoneLink value={contact.phone} />{contact.alternatePhone && <small>Alternate: <PhoneLink value={contact.alternatePhone} /></small>}{record.customer?.phone && record.customer.phone !== contact.phone && <small>Account: <PhoneLink value={record.customer.phone} /></small>}</td>
          <td><AddressDetails address={contact.address} source={contact.addressSource} needsConfirmation={contact.needsConfirmation} /></td>
          {booking && <td>{record.date || record.bookingDate || 'Not scheduled'}<small>{record.slot}</small></td>}
          <td><strong>INR {record.total ?? record.amount ?? 0}</strong><small>{record.paymentMethod || 'Not provided'} / {record.paymentStatus || 'Not provided'}</small>{record.paymentMethod === 'COD' && record.paymentStatus !== 'completed' && <small>Collect on {booking ? 'visit' : 'delivery'}</small>}</td>
          <td>{booking ? <select aria-label={`Status for ${record.id}`} value={record.status || 'pending'} disabled={updating === record.id} onChange={(event) => changeStatus(record.id, event.target.value)}>{record.status && !STATUSES.includes(record.status) && <option value={record.status} disabled>{record.status}</option>}{STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}</select> : <span className="admin-badge">{record.status || 'pending'}</span>}</td>
          <td><button type="button" className="admin-btn admin-btn-secondary admin-btn-sm" onClick={() => open(record)}>Details</button></td>
        </tr>;
      })}</tbody>
    </table>{!loading && !error && !records.length && <p className="admin-empty">No {title.toLowerCase()} yet.</p>}</div>
    {selected && <section className="admin-card admin-record-details" aria-label={`${booking ? 'Booking' : 'Order'} details`}>
      <h2>{booking ? 'Booking' : 'Order'} #{selected.id}</h2>
      <dl className="admin-detail-grid">
        <div><dt>Customer / account</dt><dd>{selected.customer?.name || 'Not provided'}<br />{selected.userId || 'Guest'}<br />{selected.customer?.email}</dd></div>
        <div><dt>Recipient / person to contact</dt><dd>{selectedContact.recipientName || 'Not provided'}<br /><PhoneLink value={selectedContact.phone} />{selectedContact.alternatePhone && <><br />Alternate: <PhoneLink value={selectedContact.alternatePhone} /></>}</dd></div>
        <div><dt>{booking ? 'Visit address' : 'Delivery address'}</dt><dd><AddressDetails address={selectedContact.address} source={selectedContact.addressSource} needsConfirmation={selectedContact.needsConfirmation} /></dd></div>
        <div><dt>{booking ? 'Appointment' : 'Created'}</dt><dd>{booking ? `${selected.date || selected.bookingDate || 'Not scheduled'} ${selected.slot || ''}` : selected.createdAt}</dd></div>
        <div><dt>Items / services</dt><dd>{itemSummary(selected)}{booking && selected.items?.map((item) => <small key={item.id}>{item.name}: {item.duration || 'Duration not provided'} {item.duration ? 'min' : ''}</small>)}</dd></div>
        <div><dt>Payment</dt><dd>Subtotal: INR {selected.subtotal ?? 0}<br />Discount: INR {selected.discount ?? 0}<br />Delivery: INR {selected.deliveryFee ?? 0}<br />Total: INR {selected.total ?? selected.amount ?? 0}<br />{selected.paymentMethod} / {selected.paymentStatus}<br />{selected.paymentId}</dd></div>
        <div><dt>Notes / special requests</dt><dd>{selected.notes || 'None provided'}</dd></div>
      </dl>
      <button type="button" className="admin-btn admin-btn-secondary" onClick={() => setSelectedId(null)}>Close details</button>
    </section>}
  </div></AdminLayout>;
}
