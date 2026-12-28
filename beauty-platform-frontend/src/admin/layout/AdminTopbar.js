import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import AdminNotifications from './AdminNotifications';
import authService from "../../auth/services/authService";
import API from '../../services/api';
import useSession from '../../auth/hooks/useSession';
import "./AdminTopbar.css";

const TITLES = {
  "/admin/dashboard": "Dashboard",
  "/admin/operations": "Operations control",
  "/admin/services": "Services",
  "/admin/products": "Products",
  "/admin/offers": "Offers",
  "/admin/content": "Homepage content",
  "/admin/footer": "Footer",
  "/admin/orders": "Orders",
  "/admin/bookings": "Bookings",
  "/admin/users": "Users",
  "/admin/reviews": "Reviews",
};

export default function AdminTopbar({ onMenuToggle, menuButton, menuOpen = false }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { token } = useSession('admin');
  const [account, setAccount] = useState(null);
  const user = account?.token === token ? account.user : null;
  const accountFailed = account?.token === token && account.failed;
  const name = user?.name?.trim() || user?.email || (accountFailed ? 'Account unavailable' : 'Loading account…');
  const initials = user ? (user.name?.trim() || user.email || 'A').split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() : 'A';

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    API.get('/admin/me', { authRole: 'admin', skipAuthRedirect: true }).then(({ data }) => {
      if (!cancelled) setAccount({ token, user: data.user });
    }).catch(() => {
      if (!cancelled) setAccount({ token, failed: true });
    });
    return () => { cancelled = true; };
  }, [token]);

  const handleLogout = async () => {
    await authService.logout('admin');
    navigate('/admin/login', { replace: true });
  };

  const title = pathname.startsWith("/admin/bookings/") ? "Booking details"
    : pathname.startsWith("/admin/users/") ? "User details" : TITLES[pathname] || "Admin";

  return (
    <header className="admin-topbar">
      <div className="admin-topbar-left">
        <button
          type="button"
          className="admin-menu-btn"
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          ref={menuButton}
          aria-controls="admin-navigation"
          aria-expanded={menuOpen}
          onClick={onMenuToggle}
        >
          <span />
          <span />
          <span />
        </button>
        <div className="admin-topbar-titles">
          <span className="admin-topbar-eyebrow">Oraya Beauty</span>
          <h3>{title}</h3>
        </div>
      </div>

      <div className="admin-topbar-actions">
        {token && <AdminNotifications key={token} />}
        <span className="admin-topbar-user" title={user ? `Signed in as ${user.email}` : name} aria-label={user ? `Signed in as ${user.name || user.email}, ${user.email}` : name}>
          <span className="admin-user-avatar" aria-hidden="true">{initials}</span>
          <span className="admin-user-details">
            <span className="admin-user-caption">Signed in</span>
            <span className="admin-user-name">{name}</span>
            {user?.name?.trim() && user.email && <span className="admin-user-email">{user.email}</span>}
          </span>
        </span>
        <button type="button" className="admin-notif-btn admin-logout-btn" onClick={handleLogout} aria-label="Sign out of admin">
          Sign out
        </button>
      </div>
    </header>
  );
}
