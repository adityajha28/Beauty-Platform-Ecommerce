import { useState, useEffect, useCallback } from "react";
import AdminLayout from "../../layout/AdminLayout";
import AdminModal from "../../components/AdminModal";
import AdminImageField from "../../components/AdminImageField";
import SpecialPackages from "./SpecialPackages";
import WhatsAppCampaign from "../../components/WhatsAppCampaign";
import {
  listServiceCategories,
  saveServiceCategory,
  deleteServiceCategory,
  listServices,
  saveService,
  deleteService,
} from "../../services/adminApi";
import { uid } from "../../../services/cmsStorage";
import { isPackagesCategory } from "../../../utils/packageCategory";
import "../../styles/admin-pages.css";

const emptyCat = () => ({ id: "", name: "", slug: "", image: "", description: "", sortOrder: 0, isActive: true });
const emptySvc = () => ({
  id: "", categoryId: "", name: "", price: "", duration: "", image: "", description: "",
  isActive: true, isPopular: false, isAvailable: true,
});

export default function AdminServices() {
  const [tab, setTab] = useState("categories");
  const [categories, setCategories] = useState([]);
  const [services, setServices] = useState([]);
  const [catalogReady, setCatalogReady] = useState(false);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const editingSystemCategory = tab === 'categories' && categories.some(c => c.id === form.id && isPackagesCategory(c));
  const regularCategories = categories.filter(c => !isPackagesCategory(c));
  const needsCategory = id => categories.some(c => c.id === id && isPackagesCategory(c));

  const load = useCallback(async () => {
    setCatalogReady(false);
    try {
      const [cats, svcs] = await Promise.all([listServiceCategories(), listServices()]);
      setCategories(cats);
      setServices(svcs);
      setCatalogReady(true);
    } catch (err) { setError(err.response?.data?.message || 'Could not load items.'); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openNew = () => {
    setForm(tab === "categories" ? emptyCat() : emptySvc());
    setModal("edit");
  };

  const openEdit = (item) => {
    setError('');
    setForm(tab === 'services' && needsCategory(item.categoryId) ? { ...item, categoryId: '' } : { ...item });
    setModal("edit");
  };

  const togglePackages = async (category) => {
    setSaving(true);
    setError('');
    try {
      const updated = await saveServiceCategory({ ...category, isActive: category.isActive === false });
      setCategories(current => current.map(c => c.id === updated.id ? updated : c));
    } catch (err) {
      setError(err.response?.data?.message || 'Could not change package visibility.');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (uploading || saving) return;
    setError('');
    setSaving(true);
    try {
      const payload = {
        ...form,
        id: form.id || uid(tab === "categories" ? "cat" : "svc"),
        sortOrder: Number(form.sortOrder) || 0,
        price: form.price !== undefined ? Number(form.price) : undefined,
        duration: form.duration !== undefined ? Number(form.duration) : undefined,
        slug: form.slug || form.name?.toLowerCase().replace(/\s+/g, "-"),
      };
      if (tab === "categories") await saveServiceCategory(payload);
      else await saveService(payload);
      setModal(null);
      await load();
    } catch (err) { setError(err.response?.data?.message || 'Could not save this item.'); }
    finally { setSaving(false); }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Delete this item?")) return;
    try {
      if (tab === "categories") await deleteServiceCategory(id);
      else await deleteService(id);
      await load();
    } catch (err) { setError(err.response?.data?.message || 'Could not delete this item.'); }
  };

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <AdminLayout>
      <div className="admin-page">
        <header className="admin-page-header">
          <div>
            <h1>Services</h1>
            <p>Manage categories, services and custom packages.</p>
          </div>
          {tab !== "packages" && <button type="button" className="admin-btn admin-btn-primary" onClick={openNew}>
            + Add {tab === "categories" ? "category" : "service"}
          </button>}
        </header>

        <div className="admin-tabs">
          <button type="button" className={`admin-tab${tab === "categories" ? " active" : ""}`} onClick={() => setTab("categories")}>Categories</button>
          <button type="button" className={`admin-tab${tab === "services" ? " active" : ""}`} onClick={() => setTab("services")}>Services</button>
          <button type="button" className={`admin-tab${tab === "packages" ? " active" : ""}`} onClick={() => setTab("packages")}>Special Packages</button>
        </div>

        {error && <p role="alert" className="admin-msg-error">{error}</p>}
        {tab === "packages" ? catalogReady && <SpecialPackages categories={categories} services={services} /> :
        <div className="admin-card admin-table-wrap">
          {tab === "categories" ? (
            <table className="admin-table">
              <thead>
                <tr><th>Image</th><th>Name</th><th>Type</th><th>Slug</th><th>Status</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {categories.map((c) => (
                  <tr key={c.id}>
                    <td>{c.image && <img src={c.image} alt="" className="admin-thumb" />}</td>
                    <td><strong>{c.name}</strong></td>
                    <td>{isPackagesCategory(c) ? <span className="admin-badge pending">System</span> : 'Regular'}</td>
                    <td>{c.slug}</td>
                    <td><span className={`admin-badge ${c.isActive !== false ? "ok" : "off"}`}>{c.isActive !== false ? "Active" : "Hidden"}</span></td>
                    <td>
                      <div className="admin-dashboard-actions">
                        {isPackagesCategory(c) && <>
                          <button type="button" className="admin-btn admin-btn-primary admin-btn-sm" onClick={() => setTab("packages")}>Manage packages</button>
                          <button type="button" className="admin-btn admin-btn-secondary admin-btn-sm" disabled={saving}
                            onClick={() => togglePackages(c)}>{c.isActive === false ? 'Enable' : 'Disable'}</button>
                        </>}
                        <button type="button" className="admin-btn admin-btn-secondary admin-btn-sm" disabled={saving} onClick={() => openEdit(c)}>Edit</button>
                        {!isPackagesCategory(c) && <button type="button" className="admin-btn admin-btn-danger admin-btn-sm" onClick={() => handleDelete(c.id)}>Delete</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="admin-table">
              <thead>
                <tr><th>Image</th><th>Name</th><th>Category</th><th>Price</th><th>Duration</th><th>Availability</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {services.map((s) => (
                  <tr key={s.id}>
                    <td><img src={s.image} alt="" className="admin-thumb" /></td>
                    <td><strong>{s.name}</strong></td>
                    <td>{categories.find((c) => c.id === s.categoryId)?.name || "—"}
                      {needsCategory(s.categoryId) && <div className="admin-badge pending">Choose a regular category</div>}
                    </td>
                    <td>₹{s.price}</td>
                    <td>{s.duration} min</td>
                    <td>{s.isAvailable === false ? 'Unavailable' : 'Available'}</td>
                    <td>
                      {s.isActive !== false && s.isAvailable !== false && <WhatsAppCampaign kind="service" item={s} />}
                      <button type="button" className="admin-btn admin-btn-secondary admin-btn-sm" onClick={() => openEdit(s)}>Edit</button>{" "}
                      <button type="button" className="admin-btn admin-btn-danger admin-btn-sm" onClick={() => handleDelete(s.id)}>Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {(tab === "categories" ? categories : services).length === 0 && (
            <p className="admin-empty">No items yet. Add your first {tab === "categories" ? "category" : "service"}.</p>
          )}
        </div>}

        <AdminModal open={modal === "edit"} title={form.id ? "Edit" : "Add"} onClose={() => setModal(null)}>
          <form className="admin-form" onSubmit={handleSave}>
            {tab === "categories" ? (
              <>
                <div className="admin-field"><label>Name</label><input value={form.name || ""} onChange={(e) => set("name", e.target.value)} required /></div>
                <div className="admin-field"><label htmlFor="category-slug">Slug</label>
                  <input id="category-slug" readOnly={editingSystemCategory} value={form.slug || ""} onChange={(e) => set("slug", e.target.value)} />
                  {editingSystemCategory && <small>This system link stays fixed when you change the display name.</small>}
                </div>
                <AdminImageField value={form.image} onChange={(url) => set("image", url)} onUploadingChange={setUploading} />
                <div className="admin-field"><label>Description</label><textarea value={form.description || ""} onChange={(e) => set("description", e.target.value)} /></div>
              </>
            ) : (
              <>
                <div className="admin-field">
                  <label htmlFor="service-category">Category</label>
                  <select id="service-category" value={form.categoryId || ""} onChange={(e) => set("categoryId", e.target.value)} required>
                    <option value="">Select…</option>
                    {regularCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  <small>Choose a regular category here. Manage eligibility for each tier in Special Packages.</small>
                </div>
                <div className="admin-field"><label>Name</label><input value={form.name || ""} onChange={(e) => set("name", e.target.value)} required /></div>
                <div className="admin-field"><label>Price (₹)</label><input type="number" value={form.price ?? ""} onChange={(e) => set("price", e.target.value)} required /></div>
                <div className="admin-field"><label>Duration (min)</label><input type="number" value={form.duration ?? ""} onChange={(e) => set("duration", e.target.value)} /></div>
                <AdminImageField value={form.image} onChange={(url) => set("image", url)} onUploadingChange={setUploading} />
                <div className="admin-field"><label>Description</label><textarea value={form.description || ""} onChange={(e) => set("description", e.target.value)} /></div>
                <label><input type="checkbox" checked={!!form.isPopular} onChange={(e) => set("isPopular", e.target.checked)} /> Popular service</label>
                {[['details', 'Full service details'], ['included', "What's included"], ['preparation', 'Before the appointment']].map(([key, label]) => <div className="admin-field" key={key}><label htmlFor={`service-${key}`}>{label}</label><textarea id={`service-${key}`} rows={4} maxLength={5000} value={form[key] || ''} onChange={(event) => set(key, event.target.value)} /></div>)}
                <label><input type="checkbox" checked={form.isAvailable !== false} onChange={(e) => set('isAvailable', e.target.checked)} /> Available for booking</label>
                <small>Unavailable services remain visible with a Notify me button.</small>
              </>
            )}
            <label><input type="checkbox" checked={form.isActive !== false} onChange={(e) => set("isActive", e.target.checked)} /> Active / visible on site</label>
            {error && <p role="alert" className="admin-msg-error">{error}</p>}
            <div className="admin-form-actions">
              <button type="submit" className="admin-btn admin-btn-primary" disabled={uploading || saving}>{saving ? "Saving..." : "Save"}</button>
              <button type="button" className="admin-btn admin-btn-secondary" onClick={() => setModal(null)}>Cancel</button>
            </div>
          </form>
        </AdminModal>
      </div>
    </AdminLayout>
  );
}
