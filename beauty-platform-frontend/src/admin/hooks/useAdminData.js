import { useCallback, useEffect, useRef, useState } from 'react';

export default function useAdminData(loader) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const active = useRef(false);
  const request = useRef(0);
  const refresh = useCallback(async () => {
    const sequence = ++request.current;
    setLoading(true);
    setError('');
    try {
      const result = await loader();
      if (active.current && sequence === request.current) setData(result);
    } catch (err) {
      if (active.current && sequence === request.current) setError(err.response?.data?.message || 'Could not refresh dashboard data. Please try again.');
    } finally {
      if (active.current && sequence === request.current) setLoading(false);
    }
  }, [loader]);
  useEffect(() => {
    active.current = true;
    refresh();
    const onFocus = () => { if (document.visibilityState !== 'hidden') refresh(); };
    window.addEventListener('focus', onFocus);
    const timer = window.setInterval(onFocus, 30000);
    return () => { active.current = false; ++request.current; window.removeEventListener('focus', onFocus); window.clearInterval(timer); };
  }, [refresh]);
  return { data, loading, error, refresh };
}
