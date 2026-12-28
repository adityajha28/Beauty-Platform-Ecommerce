import { useLayoutEffect, useState } from 'react';
import useSession from '../auth/hooks/useSession';
import { customerSessionId } from '../utils/authStorage';

const STORAGE_KEY = 'oraya_service_cart_v1';

function validItem(item) {
  return typeof item?.id === 'string' && item.id.length > 0 && typeof item.name === 'string'
    && (typeof item.price === 'number' || typeof item.price === 'string')
    && Number.isFinite(Number(item.price)) && Number(item.price) >= 0
    && Number.isSafeInteger(item.quantity) && item.quantity > 0
    && (item.packageServiceIds == null || (Array.isArray(item.packageServiceIds)
      && item.packageServiceIds.every(id => typeof id === 'string')))
    && (item.selectedServices == null || (Array.isArray(item.selectedServices)
      && item.selectedServices.every(service => typeof service?.name === 'string' || typeof service === 'string')));
}

function restore(owner) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY));
    if (!Array.isArray(saved?.items) || (saved.owner !== null && saved.owner !== owner)) return [];
    return saved.items.filter(validItem);
  } catch {
    return [];
  }
}

export default function useServiceCart() {
  const { token } = useSession('customer');
  const customerId = customerSessionId(token);
  const [owner, setOwner] = useState(customerId);
  // Checkout redirects on its first render if the cart is empty.
  const [items, setItems] = useState(() => restore(customerId));

  // Carry guest selections into sign-in, but never across customer accounts.
  if (owner !== customerId) {
    setOwner(customerId);
    if (owner !== null) setItems([]);
  }

  useLayoutEffect(() => {
    try {
      if (items.length) sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ owner, items }));
      else sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Storage may be blocked or full. Keep the cart usable in memory.
      try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* Storage unavailable. */ }
    }
  }, [items, owner]);

  return [items, setItems];
}
