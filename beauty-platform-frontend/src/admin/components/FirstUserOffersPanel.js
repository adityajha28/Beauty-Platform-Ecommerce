import { useEffect, useState } from 'react';
import { getFirstUserOffers, saveFirstUserOffers } from '../services/adminApi';

export default function FirstUserOffersPanel() {
  const [offers, setOffers] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    getFirstUserOffers().then((data) => { if (active) setOffers(data.offers); })
      .catch((err) => { if (active) setError(err.response?.data?.message || 'Could not load welcome offers. Refresh to retry.'); });
    return () => { active = false; };
  }, []);

  const update = (type, key, value) => {
    setMessage('');
    setOffers((current) => ({ ...current, [type]: { ...current[type], [key]: value } }));
  };

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const payload = Object.fromEntries(Object.entries(offers).map(([type, offer]) => [type, {
        ...offer, discountPercent: Number(offer.discountPercent), maxUses: Number(offer.maxUses),
      }]));
      const result = await saveFirstUserOffers(payload);
      setOffers(result.offers);
      setMessage('Welcome offers saved. New checkouts will use these rules.');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save welcome offers. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="admin-card admin-welcome-offers" aria-labelledby="welcome-offers-heading">
      <h2 id="welcome-offers-heading">New-customer offers</h2>
      <p>Manage discounts on each customer’s first service bookings and product orders. Changes keep their existing order counts.</p>
      {error && <p role="alert" className="admin-msg-error">{error}</p>}
      {!offers && !error && <p role="status">Loading welcome offers…</p>}
      {offers && <form onSubmit={save} className="admin-form">
        <div className="admin-welcome-grid">
          {['service', 'product'].map((type) => (
            <fieldset key={type} disabled={saving}>
              <legend>{type === 'service' ? 'Service bookings' : 'Product orders'}</legend>
              <label><input type="checkbox" checked={offers[type].isActive} onChange={(e) => update(type, 'isActive', e.target.checked)} /> Enabled</label>
              <div className="admin-field">
                <label htmlFor={`${type}-coupon`}>Coupon code</label>
                <input id={`${type}-coupon`} type="text" required minLength={3} maxLength={32}
                  pattern="[A-Za-z0-9][A-Za-z0-9_\-]{2,31}" autoCapitalize="characters" spellCheck={false}
                  placeholder={type === 'service' ? 'WELCOME15' : 'SHOP10'}
                  value={offers[type].code || ''} onChange={(e) => update(type, 'code', e.target.value.toUpperCase())}
                  aria-describedby={`${type}-coupon-help`} />
                <small id={`${type}-coupon-help`}>3–32 letters, numbers, hyphens or underscores. The same code applies to each eligible checkout.</small>
              </div>
              <div className="admin-field">
                <label htmlFor={`${type}-discount`}>Discount (%)</label>
                <input id={`${type}-discount`} type="number" min="1" max="100" step="1" required value={offers[type].discountPercent} onChange={(e) => update(type, 'discountPercent', e.target.value)} />
              </div>
              <div className="admin-field">
                <label htmlFor={`${type}-limit`}>First eligible {type === 'service' ? 'bookings' : 'orders'}</label>
                <input id={`${type}-limit`} type="number" min="1" max="20" step="1" required value={offers[type].maxUses} onChange={(e) => update(type, 'maxUses', e.target.value)} />
              </div>
              <p>{offers[type].discountPercent}% off the first {offers[type].maxUses} {type === 'service' ? 'service bookings' : 'product orders'}.</p>
            </fieldset>
          ))}
        </div>
        <p>Enabled offers appear automatically in the homepage offer strip. Editing a code replaces the previous code without resetting customer usage.</p>
        <div><button className="admin-btn admin-btn-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save welcome offers'}</button></div>
        {message && <p role="status" className="admin-msg-success">{message}</p>}
      </form>}
    </section>
  );
}
