import { useEffect, useRef, useState } from 'react';
import API from '../../services/api';
import useSession from '../../auth/hooks/useSession';
import './availability.css';

export default function NotifyButton({ item, type }) {
  const { token } = useSession('customer');
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [message, setMessage] = useState('');
  const currentToken = useRef(token);
  currentToken.current = token;
  useEffect(() => { setSaved(false); setMessage(''); }, [token, item.id]);
  const subscribe = async (event) => {
    event.preventDefault(); event.stopPropagation();
    if (!token) { setMessage('Please sign in as a customer to receive availability alerts.'); return; }
    setPending(true); setMessage('');
    try {
      await API.post('/availability/subscribe', { type, itemId: item.id }, { authRole: 'customer', skipAuthRedirect: true });
      if (currentToken.current !== token) return;
      setSaved(true); setMessage('Saved. You will get an in-app alert when available.');
    } catch (error) { setMessage(error.response?.data?.message || 'Could not save your request. Please retry.'); }
    finally { setPending(false); }
  };
  return <div className="availability-notify" onClick={(event) => event.stopPropagation()}>
    <span className="availability-label">{type === 'product' ? 'Out of stock' : 'Currently unavailable'}</span>
    <button type="button" onClick={subscribe} disabled={pending || saved}>{pending ? 'Saving…' : saved ? 'Notification requested' : 'Notify me'}</button>
    {message && <small role="status">{message}</small>}
  </div>;
}
