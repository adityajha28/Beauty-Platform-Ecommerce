import { useState } from 'react';
import { createPortal } from 'react-dom';
import API from '../../services/api';
import AdminModal from './AdminModal';

export default function WhatsAppCampaign({ kind, item }) {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState(null);
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const path = '/admin/whatsapp/' + kind + '/' + encodeURIComponent(item.id);

  async function refresh(id) {
    const response = await API.get('/admin/whatsapp/campaigns/' + id);
    setStatus(response.data);
  }

  async function request(action) {
    setBusy(true);
    setError('');
    try {
      if (action === 'preview') {
        setOpen(true);
        setStatus(null);
        setPreview(null);
        const { data } = await API.get(path + '/preview');
        setPreview(data);
        if (data.started) await refresh(data.id);
      } else {
        if (action === 'send') {
          await API.post(path + '/send', { version: preview.version });
          setPreview({ ...preview, started: true });
        }
        await refresh(preview.id);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load campaign details. Reopen the preview to check the status.');
    } finally {
      setBusy(false);
    }
  }

  const canSend = preview?.count > 0 && (!preview.started || status?.incomplete);
  return <>
    <button type="button" className="admin-btn admin-btn-secondary admin-btn-sm"
      disabled={busy} onClick={() => request('preview')}>WhatsApp</button>{' '}
    {open && createPortal(
      <AdminModal open title={kind === 'offer' ? 'Share offer on WhatsApp' : 'Announce service on WhatsApp'}
        onClose={() => { if (!busy) setOpen(false); }}>
        {preview && <>
          <p>{preview.mode === 'test' ? 'Test sender · Only Meta-approved test recipients can receive this message.' : 'Production sender'}</p>
          <div className="admin-card" style={{ padding: '1rem', overflowWrap: 'anywhere' }}>
            <strong>{preview.values[0]}</strong>
            {kind === 'offer'
              ? <p>{preview.values[1]}% off the next service booking with code <strong>{preview.values[2]}</strong>.</p>
              : <><p>{preview.values[1]}</p><p>Starting at ₹{preview.values[2]}</p></>}
            <small>Each message includes the customer's name and instructions to reply STOP.</small>
          </div>
          {!preview.started && <p>{preview.count} subscribed customer{preview.count === 1 ? '' : 's'}</p>}
        </>}
        {status && <div role="status">
          <p>Today's campaign · {status.total} recipients</p>
          <p>{Object.entries(status.counts).map(([key, count]) => key + ': ' + count).join(' · ')}</p>
        </div>}
        {error && <p role="alert" className="admin-msg-error">{error}</p>}
        <div className="admin-form-actions">
          <button type="button" className="admin-btn admin-btn-secondary" disabled={busy} onClick={() => setOpen(false)}>Close</button>
          {preview?.started && <button type="button" className="admin-btn admin-btn-secondary" disabled={busy} onClick={() => request('refresh')}>Refresh status</button>}
          {canSend && <button type="button" className="admin-btn admin-btn-primary" disabled={busy} onClick={() => request('send')}>
            {status?.incomplete ? 'Resume campaign' : 'Send to ' + preview.count + ' on WhatsApp'}
          </button>}
          {busy && <span role="status">Please wait…</span>}
        </div>
      </AdminModal>, document.body)}
  </>;
}
