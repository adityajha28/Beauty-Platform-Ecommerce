import { useState, useEffect, useCallback } from "react";
import { useSearchParams } from 'react-router-dom';
import AdminLayout from "../../layout/AdminLayout";
import CustomerLink from '../../components/CustomerLink';
import { listReviews, updateReview, deleteReview } from "../../services/adminApi";
import "../../styles/admin-pages.css";

export default function AdminReviews() {
  const [params, setParams] = useSearchParams();
  const reviewId = params.get('review');
  const [reviews, setReviews] = useState([]);
  const [filter, setFilter] = useState("all");
  const [type, setType] = useState('all');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setReviews(await listReviews()); }
    catch (err) { setError(err.response?.data?.message || 'Could not load reviews. Please retry.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = reviewId ? reviews.filter(r => r.id === reviewId) : reviews.filter((r) => (filter === 'all' || r.status === filter) && (type === 'all' || r.targetType === type) && [r.name, r.email, r.phone, r.targetName, r.text].some((value) => String(value || '').toLowerCase().includes(search.toLowerCase())));

  const setStatus = async (item, status) => {
    setBusy(item.id); setError('');
    try { await updateReview({ id: item.id, status }); await load(); }
    catch (err) { setError(err.response?.data?.message || 'Could not update this review.'); }
    finally { setBusy(null); }
  };

  const remove = async (id) => {
    if (!window.confirm("Delete this review?")) return;
    setBusy(id); setError('');
    try { await deleteReview(id); await load(); }
    catch (err) { setError(err.response?.data?.message || 'Could not delete this review.'); }
    finally { setBusy(null); }
  };

  return (
    <AdminLayout>
      <div className="admin-page">
        <header className="admin-page-header">
          <div>
            <h1>Reviews</h1>
            <p>Publish or reject service and product feedback across the website. {reviews.filter((review) => review.status === 'pending').length} pending approval.</p>
          </div>
          <button type="button" className="admin-btn admin-btn-secondary" onClick={load} disabled={loading}>Refresh reviews</button>
        </header>
        {error && <p role="alert" className="admin-msg-error">{error}</p>}
        {loading && <p role="status">Loading reviews…</p>}
        {reviewId ? <p><button className="admin-btn admin-btn-secondary" onClick={() => setParams({})}>Back to reviews</button></p> : <>
        <div className="catalog-toolbar"><label>Review type <select value={type} onChange={(event) => setType(event.target.value)}><option value="all">All types</option><option value="service">Services</option><option value="product">Products</option></select></label><label>Search reviews <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Customer, item or feedback" /></label></div>

        <div className="admin-tabs">
          {["all", "pending", "approved", "rejected"].map((f) => (
            <button key={f} type="button" className={`admin-tab${filter === f ? " active" : ""}`} onClick={() => setFilter(f)}>{f}</button>
          ))}
        </div>

        </>}
        <div className="admin-card admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr><th>User</th><th>Rating</th><th>For</th><th>Review</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id}>
                  <td><strong>{r.name}</strong><div>{r.email}</div><div>{r.phone}</div><small><CustomerLink record={r} fallback="Legacy review" /></small><div><small>{r.createdAt ? new Date(r.createdAt).toLocaleString('en-IN') : ''}</small></div></td>
                  <td>{"★".repeat(r.rating || 0)}</td>
                  <td><strong>{r.targetName || r.service || r.targetType}</strong><div>{r.targetType}</div><small>{r.targetId}</small></td>
                  <td style={{ maxWidth: 220 }}>{r.text}</td>
                  <td><span className={`admin-badge ${r.status === "approved" ? "ok" : r.status === "pending" ? "pending" : "off"}`}>{r.status || "pending"}</span></td>
                  <td><fieldset disabled={busy !== null} style={{ border: 0, padding: 0 }}>
                    {r.status !== "approved" && <button type="button" className="admin-btn admin-btn-primary admin-btn-sm" onClick={() => setStatus(r, "approved")}>Approve</button>}{" "}
                    {r.status !== "rejected" && <button type="button" className="admin-btn admin-btn-secondary admin-btn-sm" onClick={() => setStatus(r, "rejected")}>Reject</button>}{" "}
                    <button type="button" className="admin-btn admin-btn-danger admin-btn-sm" onClick={() => remove(r.id)}>Delete</button>
                  </fieldset></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && !error && filtered.length === 0 && <p className="admin-empty">{reviewId ? 'Review no longer available.' : 'No reviews in this filter.'}</p>}
        </div>
      </div>
    </AdminLayout>
  );
}
