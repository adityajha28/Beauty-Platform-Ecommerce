import { useEffect, useState } from 'react';
import { getSpecialPackages, saveSpecialPackages } from '../../services/adminApi';
import { isPackagesCategory } from '../../../utils/packageCategory';
import './Services.css';

const sizes = [4, 5];

export default function SpecialPackages({ services, categories }) {
  const [draft, setDraft] = useState(null);
  const [query, setQuery] = useState('');
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true;
    getSpecialPackages().then(config => {
      if (current) setDraft(config);
    }).catch(() => {
      if (current) setError('Could not load package settings. Reopen this tab to retry.');
    });
    return () => { current = false; };
  }, []);

  if (!draft) return error ? <p role="alert">{error}</p> : <p role="status">Loading packages…</p>;

  const names = new Map(categories.map(c => [c.id, c.name]));
  const category = categories.find(isPackagesCategory);
  const choices = services.filter(s => !s.isPackage);
  const selected = new Map(sizes.map(size => [size, new Set(draft.serviceIdsBySize[size])]));
  const matches = choices.filter(s => (!selectedOnly || sizes.some(size => selected.get(size).has(s.id))) &&
    [s.name, names.get(s.categoryId)].join(' ').toLowerCase().includes(query.trim().toLowerCase()));

  function toggleService(size, id, checked) {
    const ids = new Set(selected.get(size));
    if (checked) ids.add(id);
    else ids.delete(id);
    edit({ serviceIdsBySize: { ...draft.serviceIdsBySize, [size]: [...ids] } });
  }

  function edit(changes) {
    setSaved(false);
    setError('');
    setDraft({ ...draft, ...changes });
  }

  async function save(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      const config = await saveSpecialPackages({
        revision: draft.revision,
        prices: { 4: Number(draft.prices[4]), 5: Number(draft.prices[5]) },
        enabled: draft.enabled,
        serviceIdsBySize: Object.fromEntries(sizes.map(size => [
          size, choices.filter(s => selected.get(size).has(s.id)).map(s => s.id),
        ])),
      });
      setDraft(config);
      setSaved(true);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save packages. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return <form className="admin-card admin-card-padded package-settings" onSubmit={save}>
    <fieldset disabled={saving}>
      <h2>Special Packages</h2>
      {(!category || category.isActive === false) &&
        <p role="alert">The builder is hidden. Enable the system category in Categories to show it on the website.</p>}
      <div className="admin-form-grid">
        {sizes.map(size => {
          const included = choices.filter(s => selected.get(size).has(s.id));
          const available = included.filter(s => s.isActive !== false && s.isAvailable !== false).length;
          return <div key={size} className="package-tier">
            <div className="package-tier-heading">
              <strong>Premium {size}</strong>
              <label>
                <input type="checkbox" aria-label={`Enable Premium ${size}`} checked={draft.enabled[size]}
                  onChange={e => edit({ enabled: { ...draft.enabled, [size]: e.target.checked } })} />
                {draft.enabled[size] ? 'Enabled' : 'Disabled'}
              </label>
            </div>
            <div className="admin-field">
              <label htmlFor={`premium-${size}`}>Total price (₹)</label>
              <input id={`premium-${size}`} aria-label={`Premium ${size} total price`} type="number" min="1" step="0.01"
                required value={draft.prices[size]} onChange={event => edit({ prices: { ...draft.prices, [size]: event.target.value } })} />
            </div>
            <small>{included.length} selected · {available} available</small>
            {draft.enabled[size] && available < size &&
              <small className="package-shortage">Booking requires {size - available} more available {size - available === 1 ? 'service' : 'services'}.</small>}
          </div>;
        })}
      </div>
      <h2>Included services</h2>
      <p>Choose a tier or both for each treatment. Disabling a tier keeps its price and selections.</p>
      <div className="package-filters">
        <input type="search" aria-label="Search services or categories" placeholder="Search services or categories"
          value={query} onChange={event => setQuery(event.target.value)} />
        <label><input type="checkbox" checked={selectedOnly} onChange={event => setSelectedOnly(event.target.checked)} /> Selected only</label>
      </div>
      <div className="package-choices">
        <table>
          <thead><tr><th scope="col">Service</th>{sizes.map(size =>
            <th key={size} scope="col">Premium {size}</th>)}</tr></thead>
          <tbody>
            {matches.map(s => <tr key={s.id}>
              <th scope="row">{s.name}<small>{names.get(s.categoryId)} · ₹{s.price}
                {s.isActive === false ? ' · Hidden' : s.isAvailable === false ? ' · Unavailable' : ''}
              </small></th>
              {sizes.map(size => <td key={size}>
                <label>
                  <input type="checkbox" aria-label={`${s.name} for Premium ${size}`} checked={selected.get(size).has(s.id)}
                    onChange={event => toggleService(size, s.id, event.target.checked)} />
                </label>
              </td>)}
            </tr>)}
          </tbody>
        </table>
        {!matches.length && <p className="admin-empty">No matching services.</p>}
      </div>
      <div className="package-save">
        {!sizes.some(size => draft.enabled[size]) && <small>Both tiers are disabled. Saving will hide the builder.</small>}
        <button className="admin-btn admin-btn-primary" type="submit">{saving ? 'Saving…' : 'Save packages'}</button>
      </div>
      {saved && <p className="admin-msg-success" role="status">Package prices and services saved.</p>}
      {error && <p className="admin-msg-error" role="alert">{error}</p>}
    </fieldset>
  </form>;
}
