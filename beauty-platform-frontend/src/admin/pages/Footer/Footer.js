import { useCallback, useEffect, useState } from 'react';
import { FiArrowDown, FiArrowUp, FiCheck, FiChevronDown, FiEye, FiFileText, FiHeart, FiImage, FiLink, FiMapPin, FiMousePointer, FiPlus, FiShare2, FiTrash2 } from 'react-icons/fi';
import FooterPreview from './FooterPreview';
import AdminLayout from '../../layout/AdminLayout';
import AdminImageField from '../../components/AdminImageField';
import { getFooterSettings, saveFooterSettings } from '../../services/adminApi';
import '../../styles/admin-pages.css';
import './Footer.css';

const groups = [
  ['exploreLinks', 'Explore links', FiLink, 'exploreTitle', 'Explore heading'],
  ['careLinks', 'Client care links', FiHeart, 'careTitle', 'Client care heading'],
  ['legalLinks', 'Legal links', FiFileText],
  ['socialLinks', 'Social media links', FiShare2],
];

function EditorSection({ title, icon: Icon, hint, children, initiallyOpen = false }) {
  return (
    <details className="admin-card footer-section" open={initiallyOpen}>
      <summary>
        <span className="footer-section-icon"><Icon aria-hidden="true" /></span>
        <span>{title}</span>
        <small>{hint}</small>
        <FiChevronDown className="footer-chevron" aria-hidden="true" />
      </summary>
      <section className="footer-section-body" aria-label={title}>{children}</section>
    </details>
  );
}

function LinkRow({ group, label, link, index, count, edit, move, remove }) {
  const id = `${group}-${index}`;
  const name = `${label} ${index + 1}`;
  const icons = ['instagram', 'facebook', 'whatsapp', 'youtube', 'linkedin', 'x', 'link'];
  return (
    <fieldset className="admin-footer-link-row">
      <legend className="visually-hidden">{name}</legend>
      <div className="admin-footer-grid">
        <div className="admin-field">
          <label htmlFor={`${id}-label`}>Label</label>
          <input id={`${id}-label`} required maxLength={80} value={link.label}
            onChange={(event) => edit('label', event.target.value)} />
        </div>
        <div className="admin-field">
          <label htmlFor={`${id}-url`}>Destination</label>
          <input id={`${id}-url`} required maxLength={1000} value={link.url}
            onChange={(event) => edit('url', event.target.value)} />
        </div>
        {group === 'socialLinks' && <div className="admin-field">
          <label htmlFor={`${id}-icon`}>Icon</label>
          <select id={`${id}-icon`} value={link.icon} onChange={(event) => edit('icon', event.target.value)}>
            {icons.map((icon) => <option key={icon} value={icon}>
              {icon === 'x' ? 'X / Twitter' : icon.charAt(0).toUpperCase() + icon.slice(1)}
            </option>)}
          </select>
        </div>}
      </div>
      <div className="admin-footer-link-actions">
        <label className="footer-switch">
          <input type="checkbox" checked={link.isActive} onChange={(event) => edit('isActive', event.target.checked)} />
          Visible
        </label>
        <button type="button" className="admin-btn admin-btn-secondary" disabled={index === 0}
          onClick={() => move(-1)} aria-label={`Move ${name} up`}>
          <FiArrowUp aria-hidden="true" />
        </button>
        <button type="button" className="admin-btn admin-btn-secondary" disabled={index === count - 1}
          onClick={() => move(1)} aria-label={`Move ${name} down`}>
          <FiArrowDown aria-hidden="true" />
        </button>
        <button type="button" className="admin-btn admin-btn-danger" onClick={remove} aria-label={`Remove ${name}`}>
          <FiTrash2 aria-hidden="true" />
        </button>
      </div>
    </fieldset>
  );
}

function revealInvalidField(event) {
  let section = event.target.closest('details');
  while (section) {
    section.open = true;
    section = section.parentElement.closest('details');
  }
}

export default function AdminFooter() {
  const [footer, setFooter] = useState(null);
  const [published, setPublished] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const changed = JSON.stringify(footer) !== JSON.stringify(published);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const settings = await getFooterSettings();
      setFooter(settings);
      setPublished(settings);
    }
    catch (err) { setError(err.response?.data?.message || 'Could not load footer settings. Please retry.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const update = (key, value) => {
    setMessage('');
    setError('');
    setFooter((current) => ({ ...current, [key]: value }));
  };
  const addLink = (key) => {
    const link = { label: '', url: '', isActive: true };
    if (key === 'socialLinks') link.icon = 'link';
    update(key, [...footer[key], link]);
  };
  const editLink = (key, index, field, value) => {
    const next = [...footer[key]];
    next[index] = { ...next[index], [field]: value };
    update(key, next);
  };
  const moveLink = (key, index, delta) => {
    const next = [...footer[key]];
    [next[index], next[index + delta]] = [next[index + delta], next[index]];
    update(key, next);
  };
  const save = async (event) => {
    event.preventDefault();
    if (saving || uploading || !changed) return;
    setSaving(true); setError(''); setMessage('');
    try {
      const settings = await saveFooterSettings(footer);
      setFooter(settings);
      setPublished(settings);
      setMessage('Footer saved');
    }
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
    <div className="footer-toolbar">
      <div>
        <h1>Footer editor</h1>
        {footer && <p role="status" className={changed ? 'footer-draft' : 'footer-published'}>
          {changed ? 'Unsaved changes' : <><FiCheck aria-hidden="true" /> {message || 'Published'}</>}
        </p>}
      </div>
      {footer && <div className="footer-toolbar-actions">
        <button type="button" className="admin-btn admin-btn-secondary" onClick={() => setExpanded(true)}>
          <FiEye aria-hidden="true" /> Preview footer
        </button>
        <button type="submit" form="footer-settings" className="admin-btn admin-btn-primary" disabled={saving || uploading || !changed}>
          {saving ? 'Saving…' : 'Save footer'}
        </button>
      </div>}
      {error && <p role="alert" className="admin-msg-error">{error}</p>}
    </div>
    {loading && <p role="status">Loading footer settings…</p>}
    {!loading && !footer && <button type="button" className="admin-btn admin-btn-secondary" onClick={load}>Retry loading footer</button>}
    {footer && <div className="footer-workspace">
      <form id="footer-settings" onSubmit={save} onInvalid={revealInvalidField}>
        <fieldset disabled={saving} className="admin-footer-fields">
          <EditorSection title="Brand & logo" icon={FiImage} initiallyOpen>
            {field('description', 'Brand description', { multiline: true, maxLength: 1200 })}
            {field('tagline', 'Tagline')}
            {field('copyrightText', 'Copyright text', { maxLength: 300 })}
            <p className="admin-footer-help">Use <code>{'{year}'}</code> to display the current year automatically.</p>
            <details className="footer-logo-settings"><summary>Custom logo</summary>
              <p className="admin-footer-help">Leave the image empty to use the website logo.</p>
              <AdminImageField value={footer.logoUrl} onChange={(url) => update('logoUrl', url)} onUploadingChange={setUploading} />
              {field('logoAlt', 'Logo alternative text', { maxLength: 100, required: Boolean(footer.logoUrl) })}
            </details>
          </EditorSection>
          <EditorSection title="Contact information" icon={FiMapPin}>
            <div className="admin-footer-grid">
              {field('contactTitle', 'Contact heading', { maxLength: 80 })}
              {field('phone', 'Contact phone', { type: 'tel', maxLength: 40 })}
              {field('email', 'Contact email', { type: 'email', maxLength: 254 })}
              {field('address', 'Contact address', { multiline: true, maxLength: 1000 })}
            </div>
          </EditorSection>
          <EditorSection title="Call to action" icon={FiMousePointer} hint={footer.ctaEnabled ? 'Visible' : 'Hidden'}>
            <label className="footer-switch"><input type="checkbox" checked={footer.ctaEnabled} onChange={(event) => update('ctaEnabled', event.target.checked)} /> Show call to action</label>
            <div className="admin-footer-grid">
              {field('ctaTitle', 'Call-to-action heading', { required: footer.ctaEnabled })}
              {field('ctaText', 'Call-to-action description', { multiline: true, maxLength: 500 })}
              {field('ctaLabel', 'Button label', { maxLength: 60, required: footer.ctaEnabled })}
              {field('ctaLink', 'Button destination', { maxLength: 1000, required: footer.ctaEnabled })}
            </div>
          </EditorSection>
          {groups.map(([key, label, icon, heading, headingLabel]) => <EditorSection key={key} title={label} icon={icon}
            hint={`${footer[key].filter((link) => link.isActive).length} visible`}>
            {heading && field(heading, headingLabel, { maxLength: 80 })}
            <p className="admin-footer-help">{key === 'socialLinks' ? 'Enter each profile’s full web address.' : 'Use a site path like /services, a web address, mailto: or tel:.'} Up to 12 links.</p>
            {footer[key].map((link, index) => (
              <LinkRow key={index} group={key} label={label} link={link} index={index} count={footer[key].length}
                edit={(fieldName, value) => editLink(key, index, fieldName, value)}
                move={(delta) => moveLink(key, index, delta)}
                remove={() => update(key, footer[key].filter((_, position) => position !== index))}
              />
            ))}
            <button type="button" className="admin-btn admin-btn-secondary" disabled={footer[key].length >= 12}
              onClick={() => addLink(key)}>
              <FiPlus aria-hidden="true" /> Add {label.toLowerCase().replace(/links$/, 'link')}
            </button>
          </EditorSection>)}
        </fieldset>
      </form>
      <FooterPreview footer={footer} expanded={expanded} onOpen={() => setExpanded(true)} onClose={() => setExpanded(false)} />
    </div>}
  </div></AdminLayout>;
}
