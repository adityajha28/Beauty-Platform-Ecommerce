import { useCallback, useSyncExternalStore } from 'react';
import { getSessionScope, subscribeToAuthChanges, tokenStorage } from '../../utils/authStorage';

export default function useSession(scope = getSessionScope()) {
  const subscribe = useCallback((callback) => subscribeToAuthChanges(callback, scope), [scope]);
  const snapshot = useCallback(() => JSON.stringify(tokenStorage.getSession(scope)), [scope]);
  const value = useSyncExternalStore(subscribe, snapshot, snapshot);
  const session = JSON.parse(value);
  return { token: session?.accessToken || null, role: session ? scope : null };
}
