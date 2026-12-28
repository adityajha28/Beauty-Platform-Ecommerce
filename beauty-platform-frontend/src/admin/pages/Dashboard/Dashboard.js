import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AdminLayout from "../../layout/AdminLayout";
import AdminTeamPanel from "../../components/AdminTeamPanel";
import { getDashboardStats } from "../../services/adminApi";
import "../../styles/admin-pages.css";

export default function Dashboard() {
  const [stats, setStats] = useState({
    users: 0, orders: 0, revenue: 0, bookings: 0, pendingReviews: 0,
  });
  useEffect(() => { getDashboardStats().then(setStats); }, []);

  return (
    <AdminLayout>
      <div className="admin-page">
        <header className="admin-page-header">
          <div>
            <h1>Dashboard</h1>
            <p>Overview of your Oraya Beauty platform</p>
          </div>
        </header>

        <div className="admin-stat-grid">
          <div className="admin-stat"><strong>{stats.users}</strong><span>Users</span></div>
          <div className="admin-stat"><strong>{stats.orders}</strong><span>Orders</span></div>
          <div className="admin-stat"><strong>{stats.bookings}</strong><span>Bookings</span></div>
          <div className="admin-stat"><strong>₹{stats.revenue.toLocaleString("en-IN")}</strong><span>Revenue</span></div>
          <div className="admin-stat"><strong>{stats.pendingReviews}</strong><span>Pending reviews</span></div>
        </div>

        <AdminTeamPanel />

        <div className="admin-quick-links">
          <Link to="/admin/operations" className="admin-btn admin-btn-primary">Pause / resume orders</Link>
          <Link to="/admin/services" className="admin-btn admin-btn-secondary">Manage services</Link>
          <Link to="/admin/products" className="admin-btn admin-btn-secondary">Manage products</Link>
          <Link to="/admin/content" className="admin-btn admin-btn-secondary">Homepage images</Link>
          <Link to="/admin/reviews" className="admin-btn admin-btn-secondary">Moderate reviews</Link>
        </div>
      </div>
    </AdminLayout>
  );
}
