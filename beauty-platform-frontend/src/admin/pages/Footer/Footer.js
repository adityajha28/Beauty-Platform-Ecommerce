import { useCallback, useEffect, useState } from 'react';
import AdminLayout from '../../layout/AdminLayout';
import AdminImageField from '../../components/AdminImageField';
import { getFooterSettings, saveFooterSettings } from '../../services/adminApi';
import '../../styles/admin-pages.css';
import './Footer.css';

const groups = [
  ['exploreLinks', 'Explore links'], ['careLinks', 'Client care links'],
  ['legalLinks', 'Legal links'], ['socialLinks', 'Social media links'],
];

export default function AdminFooter() {
  const [footer, setFooter] = useState(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setFooter(await getFooterSettings()); }
    catch (err) { setError(err.response?.data?.message || 'Could not load footer settings. Please retry.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const update = (key, value) => { setMessage(''); setFooter((current) => ({ ...current, [key]: value })); };
  const editLink = (key, index, field, value) => update(key, footer[key].map((link, position) => position === index ? { ...link, [field]: value } : link));
  const moveLink = (key, index, delta) => {
    const next = [...footer[key]];
    [next[index], next[index + delta]] = [next[index + delta], next[index]];
    update(key, next);
  };
  const save = async (event) => {
    event.preventDefault();
    if (saving || uploading) return;
    setSaving(true); setError(''); setMessage('');
    try { setFooter(await saveFooterSettings(footer)); setMessage('Footer saved. The website now uses these settings.'); }
    catch (err) { setError(err.response?.data?.message || 'Could not save the footer. Your changes are still in the form.'); }
    finally { setSaving(false); }
  };
  const field = (key, label, { multiline = false, maxLength = 150, type = 'text', required = false } = {}) => {
    const props = { id: `footer-${key}`, value: footer[key], onChange: (event) => update(key, event.target.value), maxLength, required };
    return <div className="admin-field" key={key}><label htmlFor={props.id}>{label}</label>
      {multiline ? <textarea {...props} rows={3} /> : <input {...props} type={type} />}
    </div>;
  };

  return <AdminLayout><div className="admin-page admin-footer-editor">
    <header className="admin-page-header"><div><h1>Footer</h1><p>Manage the footer displayed across the website. Save your changes to publish.</p></div></header>
    {loading && <p role="status">Loading footer settings…</p>}
    {!loading && !footer && <button type="button" className="admin-btn admin-btn-secondary" onClick={load}>Retry loading footer</button>}
    {footer && <form className="admin-form" onSubmit={save}>
      <fieldset disabled={saving} className="admin-footer-fields">
        <section className="admin-card"><h2>Brand and footer text</h2>
          {field('description', 'Brand description', { multiline: true, maxLength: 1200 })}
          {field('tagline', 'Tagline')}
          {field('copyrightText', 'Copyright text', { maxLength: 300 })}
          <p className="admin-footer-help">Use {'{year}'} for the current year. Leave optional text blank to hide it.</p>
          <details><summary>Footer logo</summary>
            <p>Leave the image empty to use the website logo.</p>
            <AdminImageField value={footer.logoUrl} onChange={(url) => update('logoUrl', url)} onUploadingChange={setUploading} />
            {field('logoAlt', 'Logo alternative text', { maxLength: 100, required: Boolean(footer.logoUrl) })}
          </details>
        </section>
        <section className="admin-card"><h2>Contact information</h2><div className="admin-footer-grid">
          {field('contactTitle', 'Contact heading', { maxLength: 80 })}
          {field('phone', 'Contact phone', { type: 'tel', maxLength: 40 })}
          {field('email', 'Contact email', { type: 'email', maxLength: 254 })}
          {field('address', 'Contact address', { multiline: true, maxLength: 1000 })}
        </div></section>
        <section className="admin-card"><h2>Call to action</h2>
          <label><input type="checkbox" checked={footer.ctaEnabled} onChange={(event) => update('ctaEnabled', event.target.checked)} /> Show call to action</label>
          <div className="admin-footer-grid">
            {field('ctaTitle', 'Call-to-action heading', { required: footer.ctaEnabled })}
            {field('ctaText', 'Call-to-action description', { multiline: true, maxLength: 500 })}
            {field('ctaLabel', 'Button label', { maxLength: 60, required: footer.ctaEnabled })}
            {field('ctaLink', 'Button destination', { maxLength: 1000, required: footer.ctaEnabled })}
          </div>
        </section>
        <section className="admin-card"><h2>Link headings</h2><div className="admin-footer-grid">
          {field('exploreTitle', 'Explore heading', { maxLength: 80 })}
          {field('careTitle', 'Client care heading', { maxLength: 80 })}
        </div></section>
        {groups.map(([key, label]) => <section className="admin-card" key={key} aria-label={label}>
          <h2>{label}</h2>
          <p className="admin-footer-help">{key === 'socialLinks' ? 'Use full http:// or https:// social profile links.' : 'Use a site path such as /services, a full website URL, mailto: or tel:.'} Up to 12 links; their order below is their display order.</p>
          {footer[key].map((link, index) => <fieldset key={index} className="admin-footer-link-row">
            <legend>{label} {index + 1}</legend>
            <div className="admin-footer-grid">
              <div className="admin-field"><label htmlFor={`${key}-${index}-label`}>Label</label><input id={`${key}-${index}-label`} required maxLength={80} value={link.label} onChange={(event) => editLink(key, index, 'label', event.target.value)} /></div>
              <div className="admin-field"><label htmlFor={`${key}-${index}-url`}>Destination</label><input id={`${key}-${index}-url`} required maxLength={1000} value={link.url} onChange={(event) => editLink(key, index, 'url', event.target.value)} /></div>
              {key === 'socialLinks' && <div className="admin-field"><label htmlFor={`${key}-${index}-icon`}>Icon</label><select id={`${key}-${index}-icon`} value={link.icon} onChange={(event) => editLink(key, index, 'icon', event.target.value)}>
                {['instagram', 'facebook', 'whatsapp', 'youtube', 'linkedin', 'x', 'link'].map((icon) => <option key={icon} value={icon}>{icon === 'x' ? 'X / Twitter' : icon.charAt(0).toUpperCase() + icon.slice(1)}</option>)}
              </select></div>}
            </div>
            <div className="admin-footer-link-actions">
              <label><input type="checkbox" checked={link.isActive} onChange={(event) => editLink(key, index, 'isActive', event.target.checked)} /> Visible</label>
              <button type="button" className="admin-btn admin-btn-secondary admin-btn-sm" disabled={index === 0} onClick={() => moveLink(key, index, -1)} aria-label={`Move ${label} ${index + 1} up`}>↑</button>
              <button type="button" className="admin-btn admin-btn-secondary admin-btn-sm" disabled={index === footer[key].length - 1} onClick={() => moveLink(key, index, 1)} aria-label={`Move ${label} ${index + 1} down`}>↓</button>
              <button type="button" className="admin-btn admin-btn-danger admin-btn-sm" onClick={() => update(key, footer[key].filter((_, position) => position !== index))}>Remove</button>
            </div>
          </fieldset>)}
          <button type="button" className="admin-btn admin-btn-secondary" disabled={footer[key].length >= 12} onClick={() => update(key, [...footer[key], { label: '', url: '', isActive: true, ...(key === 'socialLinks' ? { icon: 'link' } : {}) }])}>Add {label.toLowerCase().replace(/links$/, 'link')}</button>
        </section>)}
      </fieldset>
      {error && <p role="alert" className="admin-msg-error">{error}</p>}
      {message && <p role="status" className="admin-msg-success">{message}</p>}
      <div className="admin-form-actions"><button type="submit" className="admin-btn admin-btn-primary" disabled={saving || uploading}>{saving ? 'Saving…' : 'Save footer'}</button></div>
    </form>}
    {!footer && error && <p role="alert" className="admin-msg-error">{error}</p>}
  </div></AdminLayout>;
}
