import { Fragment, useState } from 'react';
import AdminLayout from '../../layout/AdminLayout';
import { getUsersDashboard } from '../../services/adminApi';
import useAdminData from '../../hooks/useAdminData';
import AddressDetails, { PhoneLink } from '../../components/AddressDetails';
import { userColumns, userRows } from '../../utils/dashboardDetails';
import { downloadCsv } from '../../utils/csv';
import '../../styles/admin-pages.css';

export default function AdminUsers() {
  const { data, loading, error, refresh } = useAdminData(getUsersDashboard);
  const [expanded, setExpanded] = useState(null);
  const users = data?.users || [];
  const summary = data?.summary || {};

  return <AdminLayout><div className="admin-page">
    <header className="admin-page-header">
      <div><h1>Users</h1><p>Customer profiles, complete saved addresses, and account activity</p></div>
      <div className="admin-dashboard-actions">
        <button type="button" className="admin-btn admin-btn-secondary" onClick={refresh} disabled={loading}>Refresh</button>
        <button type="button" className="admin-btn admin-btn-primary" disabled={loading || Boolean(error) || !users.length} onClick={() => downloadCsv('users', userColumns, userRows(users))}>Export CSV</button>
      </div>
    </header>
    <div className="admin-stat-grid" style={{ marginBottom: '1.25rem' }}>
      <div className="admin-stat"><strong>{summary.users ?? users.length}</strong><span>Registered users</span></div>
      <div className="admin-stat"><strong>{summary.orders ?? 0}</strong><span>Product orders</span></div>
      <div className="admin-stat"><strong>{summary.bookings ?? 0}</strong><span>Service bookings</span></div>
    </div>
    {loading && <p role="status">Refreshing users...</p>}
    {error && <p role="alert" className="admin-msg-error">{error}</p>}
    <div className="admin-card admin-table-wrap"><table className="admin-table admin-fulfillment-table">
      <thead><tr><th>Name / User ID</th><th>Contact no.</th><th>Email</th><th>Default / Saved address</th><th>Orders / Bookings</th><th>Registered</th><th>Details</th></tr></thead>
      <tbody>{users.map((user) => {
        const id = user.userId || user.id;
        const address = user.addresses?.find((item) => item.isDefault) || user.addresses?.[0];
        return <Fragment key={id}>
          <tr>
            <td><strong>{user.name || 'Not provided'}</strong><small>{id}</small></td>
            <td><PhoneLink value={user.phone} /></td>
            <td>{user.email || 'Not provided'}</td>
            <td><AddressDetails address={address} /><small>{user.addresses?.length || 0} saved addresses</small></td>
            <td>{user.orderCount || 0} orders / {user.bookingCount || 0} bookings</td>
            <td>{user.createdAt || 'Not provided'}</td>
            <td><button type="button" className="admin-btn admin-btn-secondary admin-btn-sm" aria-expanded={expanded === id} onClick={() => setExpanded(expanded === id ? null : id)}>{expanded === id ? 'Hide' : 'View details'}</button></td>
          </tr>
          {expanded === id && <tr><td colSpan={7}>
            <section className="admin-user-details" aria-label={`Details for ${user.name || id}`}>
              <h2>{user.name || 'Customer'} - saved addresses</h2>
              <p>Account phone: <PhoneLink value={user.phone} /> | Email: {user.email || 'Not provided'}</p>
              <p>Registered: {user.createdAt || 'Not provided'} | Last updated: {user.updatedAt || 'Not provided'}</p>
              <div className="admin-detail-grid">{user.addresses?.map((saved, index) => <div key={saved.id || index} className="admin-user-address">
                <h3>Address {index + 1}</h3>
                <p><strong>Recipient:</strong> {saved.recipientName || user.name || 'Not provided'}<br /><strong>Contact:</strong> <PhoneLink value={saved.phone || user.phone} />{saved.alternatePhone && <><br /><strong>Alternate:</strong> <PhoneLink value={saved.alternatePhone} /></>}</p>
                <AddressDetails address={saved} />
              </div>)}</div>
              {!user.addresses?.length && <p>No saved address.</p>}
            </section>
          </td></tr>}
        </Fragment>;
      })}</tbody>
    </table>{!loading && !error && !users.length && <p className="admin-empty">No registered customers yet.</p>}</div>
  </div></AdminLayout>;
}