import { useState, useEffect, useCallback } from "react";
import AdminLayout from "../../layout/AdminLayout";
import AdminModal from "../../components/AdminModal";
import AdminImageField from "../../components/AdminImageField";
import FirstUserOffersPanel from "../../components/FirstUserOffersPanel";
import WhatsAppCampaign from "../../components/WhatsAppCampaign";
import { listOffers, saveOffer, deleteOffer } from "../../services/adminApi";
import { uid } from "../../../services/cmsStorage";
import "../../styles/admin-pages.css";

const empty = () => ({
  id: "", title: "", badge: "", description: "", code: "", discountPercent: "",
  image: "", link: "/services", isActive: true, sortOrder: 0,
});

export default function AdminOffers() {
  const [offers, setOffers] = useState([]);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(empty());
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try { setOffers(await listOffers()); } catch (err) { setError(err.response?.data?.message || 'Could not load offers.'); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const handleSave = async (e) => {
    e.preventDefault();
    if (uploading || saving) return;
    setSaving(true);
    setError('');
    try {
      await saveOffer({
        ...form,
        id: form.id || uid("off"),
        discountPercent: form.discountPercent ? Number(form.discountPercent) : undefined,
        sortOrder: Number(form.sortOrder) || 0,
      });
      setModal(null);
      await load();
    } catch (err) { setError(err.response?.data?.message || 'Could not save this offer.'); }
    finally { setSaving(false); }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Delete this offer?")) return;
    try { await deleteOffer(id); await load(); }
    catch (err) { setError(err.response?.data?.message || 'Could not delete this offer.'); }
  };

  return (
    <AdminLayout>
      <div className="admin-page">
        <header className="admin-page-header">
          <div>
            <h1>Offers</h1>
            <p>Promotions shown in the hero carousel and across the site</p>
          </div>
          <button type="button" className="admin-btn admin-btn-primary" onClick={() => { setForm(empty()); setModal("edit"); }}>
            + Add offer
          </button>
        </header>

        <FirstUserOffersPanel />
        {error && <p role="alert" className="admin-msg-error">{error}</p>}
        <h2>Promotional offers</h2>
        <p>Active promotions join the welcome offers in the homepage strip. Edit their content or display order here; hide or delete an offer to remove it.</p>
        <div className="admin-card admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr><th>Image</th><th>Title</th><th>Badge</th><th>Code</th><th>Discount</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {offers.map((o) => (
                <tr key={o.id}>
                  <td><img src={o.image} alt="" className="admin-thumb" /></td>
                  <td><strong>{o.title}</strong></td>
                  <td>{o.badge}</td>
                  <td>{o.code || "—"}</td>
                  <td>{o.discountPercent ? `${o.discountPercent}%` : "—"}</td>
                  <td><span className={`admin-badge ${o.isActive ? "ok" : "off"}`}>{o.isActive ? "Active" : "Hidden"}</span></td>
                  <td>
                    {o.isActive !== false && o.code && o.discountPercent > 0 && (o.link || '/services').split('?')[0] === '/services' &&
                      <WhatsAppCampaign kind="offer" item={o} />}
                    <button type="button" className="admin-btn admin-btn-secondary admin-btn-sm" onClick={() => { setForm({ ...o }); setModal("edit"); }}>Edit</button>{" "}
                    <button type="button" className="admin-btn admin-btn-danger admin-btn-sm" onClick={() => handleDelete(o.id)}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {offers.length === 0 && <p className="admin-empty">No offers yet.</p>}
        </div>

        <AdminModal open={modal === "edit"} title={form.id ? "Edit offer" : "Add offer"} onClose={() => setModal(null)}>
          <form className="admin-form" onSubmit={handleSave}>
            <div className="admin-field"><label>Title</label><input value={form.title || ""} onChange={(e) => set("title", e.target.value)} required /></div>
            <div className="admin-field"><label>Badge</label><input value={form.badge || ""} onChange={(e) => set("badge", e.target.value)} placeholder="EXCLUSIVE, NEW…" /></div>
            <div className="admin-field"><label>Description</label><textarea value={form.description || ""} onChange={(e) => set("description", e.target.value)} /></div>
            <div className="admin-field"><label htmlFor="promotion-code">Coupon code</label><input id="promotion-code" maxLength={32} value={form.code || ""} onChange={(e) => set("code", e.target.value.toUpperCase())} /><small>Set a unique code and discount to enable checkout redemption. Leave the code blank for a display-only promotion.</small></div>
            <div className="admin-field"><label htmlFor="promotion-discount">Discount %</label><input id="promotion-discount" type="number" min="1" max="100" step="1" required={Boolean(form.code?.trim())} value={form.discountPercent ?? ""} onChange={(e) => set("discountPercent", e.target.value)} /></div>
            <p>Promotional coupons apply to all customers for the selected Services or Products destination while active. One coupon per checkout; they can be used on subsequent checkouts.</p>
            <div className="admin-field"><label htmlFor="offer-sort-order">Display order</label><input id="offer-sort-order" type="number" step="1" value={form.sortOrder ?? 0} onChange={(e) => set('sortOrder', e.target.value)} /><small>Lower numbers appear first among promotional offers.</small></div>
            <AdminImageField value={form.image} onChange={(url) => set('image', url)} onUploadingChange={setUploading} />
            <div className="admin-field"><label htmlFor="offer-link">Link destination</label>
              <select id="offer-link" value={(form.link || '/services').split('?')[0]} onChange={(e) => set('link', e.target.value)}>
                <option value="/services">Services</option><option value="/products">Products</option>
              </select>
            </div>
            <label><input type="checkbox" checked={form.isActive !== false} onChange={(e) => set("isActive", e.target.checked)} /> Active</label>
            <div className="admin-form-actions">
              <button type="submit" className="admin-btn admin-btn-primary" disabled={uploading || saving}>{saving ? 'Saving…' : 'Save'}</button>
              <button type="button" className="admin-btn admin-btn-secondary" onClick={() => setModal(null)}>Cancel</button>
            </div>
            {error && <p role="alert" className="admin-msg-error">{error}</p>}
          </form>
        </AdminModal>
      </div>
    </AdminLayout>
  );
}
