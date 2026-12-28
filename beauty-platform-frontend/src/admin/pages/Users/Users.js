import { useCallback } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { FiArrowLeft, FiChevronRight, FiSearch } from 'react-icons/fi';
import AdminLayout from '../../layout/AdminLayout';
import { getAdminCustomer, getUsersDashboard } from '../../services/adminApi';
import useAdminData from '../../hooks/useAdminData';
import AddressDetails, { PhoneLink } from '../../components/AddressDetails';
import { userColumns, userReference, userRows } from '../../utils/dashboardDetails';
import { displayDate } from '../../utils/displayDate';
import { downloadCsv } from '../../utils/csv';
import '../../styles/admin-pages.css';
import './Users.css';

const normalizeId = value => String(value || '').trim().replace(/^#/, '').replace(/[\s-]/g, '').toUpperCase();

function UserList() {
  const { data, loading, error, refresh } = useAdminData(getUsersDashboard);
  const [params, setParams] = useSearchParams();
  const { search } = useLocation();
  const query = params.get('q') || '';
  const term = normalizeId(query);
  const users = data?.users || [];
  const summary = data?.summary || {};
  const matches = users.filter(user => !term || normalizeId(userReference(user)).includes(term)
    || normalizeId(user.userId) === term);
  function setQuery(value) {
    const next = new URLSearchParams(params);
    if (value) next.set('q', value);
    else next.delete('q');
    setParams(next, { replace: true });
  }

  return <>
    <header className="admin-page-header">
      <div><h1>Users</h1><p>Open a customer profile to see account activity and all saved addresses.</p></div>
      <div className="admin-dashboard-actions">
        <button type="button" className="admin-btn admin-btn-secondary" onClick={refresh} disabled={loading}>Refresh</button>
        <button type="button" className="admin-btn admin-btn-primary" disabled={loading || !!error || !matches.length}
          onClick={() => downloadCsv('users', userColumns, userRows(matches))}>Export CSV</button>
      </div>
    </header>
    <div className="admin-stat-grid">
      <div className="admin-stat"><strong>{summary.users ?? users.length}</strong><span>Registered users</span></div>
      <div className="admin-stat"><strong>{summary.orders ?? 0}</strong><span>Product orders</span></div>
      <div className="admin-stat"><strong>{summary.bookings ?? 0}</strong><span>Service bookings</span></div>
    </div>
    {loading && <p role="status">Refreshing users…</p>}
    {error && <p role="alert" className="admin-msg-error">{error}</p>}
    <section className="admin-card" aria-label="User list">
      <div className="users-tools">
        <label>Search by user ID
          <span><FiSearch aria-hidden="true" />
            <input type="search" value={query} placeholder="Enter a user ID, e.g. USR-K7M4P9TX"
              onChange={event => setQuery(event.target.value)} />
          </span>
        </label>
        <small role="status">{matches.length} of {users.length} users</small>
      </div>
      <div className="users-grid users-head" aria-hidden="true">
        <span>Customer / user ID</span><span>Contact</span><span>Default address</span><span>Activity</span>
      </div>
      {matches.map(user => {
        const id = userReference(user);
        const address = user.addresses?.find(item => item.isDefault) || user.addresses?.[0];
        return <article key={id} className="users-grid users-row">
          <div>
            <Link className="users-profile" to={'/admin/users/' + encodeURIComponent(id) + search}>
              <strong>{user.name || 'Customer'}</strong><span className="users-id">{id}</span>
              <FiChevronRight aria-hidden="true" />
            </Link>
            <small>Registered {displayDate(user.createdAt)}</small>
          </div>
          <div><PhoneLink value={user.phone} /><small>{user.email || 'Email not provided'}</small></div>
          <AddressDetails address={address} />
          <div>{user.orderCount || 0} orders / {user.bookingCount || 0} bookings<small>{user.addresses?.length || 0} saved addresses</small></div>
        </article>;
      })}
      {!loading && !error && !matches.length && <p className="admin-empty">{query
        ? <>No users match this ID. <button className="admin-btn admin-btn-secondary" onClick={() => setQuery('')}>Clear search</button></>
        : 'No registered customers yet.'}</p>}
    </section>
  </>;
}

function UserDetails({ id }) {
  const { search } = useLocation();
  const load = useCallback(() => getAdminCustomer(id), [id]);
  const { data: user, loading, error, refresh } = useAdminData(load);
  return <>
    <Link className="users-back" to={'/admin/users' + search}><FiArrowLeft aria-hidden="true" /> Back to users</Link>
    <header className="admin-page-header">
      <div><h1>{user?.name || 'User details'}</h1>{user && <span className="users-id">{userReference(user)}</span>}</div>
      <button type="button" className="admin-btn admin-btn-secondary" onClick={refresh} disabled={loading}>Refresh</button>
    </header>
    {loading && <p role="status">Refreshing user details…</p>}
    {error && <p role="alert" className="admin-msg-error">{error}</p>}
    {!loading && !error && !user && <p className="admin-empty">User not found.</p>}
    {user && !error && <section aria-label={'Details for ' + (user.name || userReference(user))}>
      <div className="admin-stat-grid">
        <div className="admin-stat"><strong>{user.orderCount ?? 0}</strong><span>Product orders</span></div>
        <div className="admin-stat"><strong>{user.bookingCount ?? 0}</strong><span>Service bookings</span></div>
        <div className="admin-stat"><strong>{user.addresses?.length || 0}</strong><span>Saved addresses</span></div>
      </div>
      <div className="admin-card admin-card-padded">
        <h2 className="admin-section-title">Account details</h2>
        <dl className="admin-detail-grid">
          <div><dt>Account phone</dt><dd><PhoneLink value={user.phone} /></dd></div>
          <div><dt>Email</dt><dd>{user.email || 'Not provided'}</dd></div>
          <div><dt>Registered</dt><dd>{displayDate(user.createdAt)}</dd></div>
          <div><dt>Last updated</dt><dd>{displayDate(user.updatedAt)}</dd></div>
        </dl>
      </div>
      <div className="admin-card admin-card-padded users-addresses">
        <h2 className="admin-section-title">Saved addresses</h2>
        <div className="admin-detail-grid">{user.addresses?.map((saved, index) =>
          <article key={saved.id || index} className="admin-user-address">
            <h3>Address {index + 1}{saved.isDefault && !saved.label && ' (default)'}</h3>
            <AddressDetails address={saved} />
            <p><strong>Recipient</strong> {saved.recipientName || user.name || 'Not provided'}<br />
              <strong>Contact</strong> <PhoneLink value={saved.phone || user.phone} />
              {saved.alternatePhone && <><br /><strong>Alternate</strong> <PhoneLink value={saved.alternatePhone} /></>}</p>
          </article>)}</div>
        {!user.addresses?.length && <p>No saved address.</p>}
      </div>
    </section>}
  </>;
}

export default function AdminUsers() {
  const { id } = useParams();
  return <AdminLayout><div className="admin-page users-page">
    {id ? <UserDetails key={id} id={id} /> : <UserList />}
  </div></AdminLayout>;
}
