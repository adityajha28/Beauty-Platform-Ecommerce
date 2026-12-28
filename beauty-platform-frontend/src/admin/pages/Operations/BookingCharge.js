import { useEffect, useState } from 'react';
import { getBookingCharge, saveBookingCharge } from '../../services/adminApi';
import { inr } from '../../../services/bookingPayment';

export default function BookingCharge() {
  const [current, setCurrent] = useState(null);
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setError('');
    getBookingCharge().then(paise => {
      if (!active) return;
      setCurrent(paise);
      setAmount(String(paise / 100));
    }).catch(() => {
      if (active) setError('Could not load the convenience charge.');
    });
    return () => { active = false; };
  }, [attempt]);

  const paise = Math.round(Number(amount) * 100);
  async function save(event) {
    event.preventDefault();
    if (saving || current === null) return;
    if (!amount || !Number.isSafeInteger(paise) || paise < 0 || paise / 100 !== Number(amount)) {
      setError('Enter a non-negative amount with up to two decimal places.');
      return;
    }
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const saved = await saveBookingCharge(paise);
      setCurrent(saved);
      setAmount(String(saved / 100));
      setMessage(saved ? 'Convenience charge saved for new bookings.' : 'Convenience charge turned off.');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save the charge. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="admin-card ops-card" onSubmit={save} aria-label="Service booking convenience charge">
      <div className="ops-toggle-info">
        <h3>Service booking convenience charge</h3>
        <p>Charge once per appointment for the professional’s travel. Coupons apply to services only. Set ₹0 to turn it off.</p>
        {current !== null && <span className={`admin-badge ${current ? 'ok' : 'off'}`}>
          {current ? `${inr(current)} per booking` : 'Off'}
        </span>}
      </div>
      {current === null ? (
        error ? <button type="button" className="admin-btn admin-btn-secondary" onClick={() => setAttempt(attempt + 1)}>Retry</button>
          : <p role="status">Loading charge…</p>
      ) : (
        <div className="ops-charge-controls">
          <div className="admin-field">
            <label htmlFor="booking-charge">Amount per booking (₹)</label>
            <input id="booking-charge" type="number" min="0" step="0.01" inputMode="decimal" required
              value={amount} disabled={saving} onChange={event => {
                setAmount(event.target.value);
                setMessage('');
                setError('');
              }} />
          </div>
          <button type="submit" className="admin-btn admin-btn-primary" disabled={saving || amount === '' || current === paise}>
            {saving ? 'Saving…' : 'Save charge'}
          </button>
        </div>
      )}
      {error && <p role="alert" className="admin-msg-error">{error}</p>}
      {message && <p role="status" className="admin-msg-success">{message}</p>}
    </form>
  );
}
