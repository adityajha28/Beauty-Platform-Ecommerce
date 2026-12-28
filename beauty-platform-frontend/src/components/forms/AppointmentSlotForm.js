import { useEffect, useState } from 'react';
import { getAvailableSlots } from '../../services/bookingService';

export default function AppointmentSlotForm({ minDate, maxDate, initialDate, busy, admin = false, onSave, onClose }) {
  const [day, setDay] = useState(initialDate || minDate || '');
  const [slot, setSlot] = useState('');
  const [reason, setReason] = useState('');
  const [available, setAvailable] = useState(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setAvailable(null); setSlot(''); setError('');
    if (day && (!minDate || day >= minDate) && (!maxDate || day <= maxDate)) {
      getAvailableSlots(day).then((slots) => { if (active) setAvailable(slots); })
        .catch(() => { if (active) setError('Could not load appointment times.'); });
    }
    return () => { active = false; };
  }, [day, minDate, maxDate, retry]);
  return <fieldset disabled={busy}><legend>Choose your new slot</legend>
    <p>{admin ? 'The customer will see the updated appointment and your reason.' : 'You can move this appointment once.'} All times are in IST.</p>
    <label>Date<input type="date" min={minDate} max={maxDate} value={day} onChange={(e) => { setSlot(''); setDay(e.target.value); }} /></label>
    <label>Time<select value={slot} onChange={(e) => setSlot(e.target.value)}><option value="">Choose a slot</option>{available?.map((s) => <option key={s}>{s}</option>)}</select></label>
    {error ? <p role="alert">{error} <button type="button" onClick={() => setRetry(retry + 1)}>Retry</button></p>
      : day && <p role="status">{available === null ? 'Checking available times…' : !available.length ? 'No slots available for this date.' : ''}</p>}
    {admin && <label>Reason for customer (optional)<textarea maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></label>}
    <button type="button" className={admin ? 'admin-btn admin-btn-primary' : 'catalog-primary'} disabled={!available?.includes(slot)} onClick={() => onSave({ date: day, slot, ...(admin ? { reason } : {}) })}>Confirm new slot</button>
    <button type="button" className={admin ? 'admin-btn admin-btn-secondary' : 'catalog-secondary'} onClick={onClose}>Keep current slot</button>
  </fieldset>;
}
