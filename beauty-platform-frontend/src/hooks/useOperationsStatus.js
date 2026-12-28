import { createContext, useContext, useEffect, useState } from 'react';
import { DEFAULT_OPERATIONS, KEYS } from '../services/cmsStorage';
import { getOperations } from '../services/cmsService';

const OperationsContext = createContext(DEFAULT_OPERATIONS);

// One server snapshot for navigation, cart, offers and checkout. Browser cache
// must never open a store that has been hidden since the previous visit.
export function OperationsProvider({ children }) {
  const [status, setStatus] = useState(null);
  useEffect(() => {
    let sequence = 0;
    const refresh = async () => {
      const request = ++sequence;
      try {
        const current = await getOperations();
        if (request === sequence) setStatus({ ...DEFAULT_OPERATIONS, ...current, productStoreEnabled: current.productStoreEnabled === true });
      } catch {
        if (request === sequence) setStatus(previous => ({ ...(previous || DEFAULT_OPERATIONS), productStoreEnabled: false }));
      }
    };
    const saved = event => { sequence++; setStatus(event.detail); };
    const storage = event => { if (event.key === KEYS.operations) refresh(); };
    const visible = () => { if (!document.hidden) refresh(); };
    refresh();
    const timer = window.setInterval(visible, 30000);
    window.addEventListener('focus', visible);
    window.addEventListener('storage', storage);
    window.addEventListener('oraya:operations', saved);
    return () => {
      sequence++;
      window.clearInterval(timer);
      window.removeEventListener('focus', visible);
      window.removeEventListener('storage', storage);
      window.removeEventListener('oraya:operations', saved);
    };
  }, []);
  return <OperationsContext.Provider value={status || { ...DEFAULT_OPERATIONS, loading: true }}>
    {children}
  </OperationsContext.Provider>;
}

export default function useOperationsStatus() {
  return useContext(OperationsContext);
}
