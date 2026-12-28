import { userStorage } from './userStorage';

export const AUTH_FLOW_KEY = 'oraya_auth_flow';
const SESSION_KEYS = {
  customer: 'bb_customer_session',
  admin: 'bb_admin_session',
};
const LEGACY_KEYS = ['bb_access_token', 'bb_refresh_token', 'bb_role', 'access_token', 'refresh_token'];

export function getSessionScope(path = window.location.pathname) {
  return path === '/admin' || path.startsWith('/admin/') ? 'admin' : 'customer';
}

function sessionKey(scope) {
  if (!SESSION_KEYS[scope]) throw new Error('Unknown session type');
  return SESSION_KEYS[scope];
}

// The server verifies signatures. Here, claims prevent mixing identities in storage.
function sessionClaims(token) {
  if (!token) return null;
  try {
    const encoded = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, '=')));
    if (!SESSION_KEYS[payload.role]) return null;
    if (payload.userType && payload.userType !== payload.role) return null;
    return payload;
  } catch {
    return null;
  }
}

function tokenRole(token) {
  return sessionClaims(token)?.role ?? null;
}

export function customerSessionId(token) {
  const claims = sessionClaims(token);
  return claims?.role === 'customer' ? claims.userId ?? null : null;
}

function migrateLegacySession() {
  const accessToken = localStorage.getItem('bb_access_token') || localStorage.getItem('access_token');
  const scope = tokenRole(accessToken);
  if (scope && !localStorage.getItem(sessionKey(scope))) {
    const refreshToken = localStorage.getItem('bb_refresh_token') || localStorage.getItem('refresh_token');
    localStorage.setItem(sessionKey(scope), JSON.stringify({
      accessToken,
      refreshToken: tokenRole(refreshToken) === scope ? refreshToken : null,
    }));
  }
  LEGACY_KEYS.forEach((key) => localStorage.removeItem(key));
}

function notifyAuthChange(scope) {
  window.dispatchEvent(new CustomEvent('oraya-auth-changed', { detail: { role: scope } }));
}

export const tokenStorage = {
  getSession(scope = getSessionScope()) {
    migrateLegacySession();
    try {
      const session = JSON.parse(localStorage.getItem(sessionKey(scope)));
      return tokenRole(session?.accessToken) === scope ? session : null;
    } catch {
      return null;
    }
  },
  set(accessToken, refreshToken, scope = getSessionScope()) {
    if (tokenRole(accessToken) !== scope || (refreshToken && tokenRole(refreshToken) !== scope)) {
      throw new Error('Token does not belong to this session type');
    }
    migrateLegacySession();
    localStorage.setItem(sessionKey(scope), JSON.stringify({ accessToken, refreshToken: refreshToken || null }));
    notifyAuthChange(scope);
  },
  getAccess(scope = getSessionScope()) {
    return tokenStorage.getSession(scope)?.accessToken || null;
  },
  getRefresh(scope = getSessionScope()) {
    return tokenStorage.getSession(scope)?.refreshToken || null;
  },
  getRole(scope = getSessionScope()) {
    return tokenStorage.getAccess(scope) ? scope : null;
  },
  isLoggedIn(scope = getSessionScope()) {
    return Boolean(tokenStorage.getAccess(scope));
  },
  clear(scope = getSessionScope()) {
    migrateLegacySession();
    localStorage.removeItem(sessionKey(scope));
    if (scope === 'customer') {
      sessionStorage.removeItem(AUTH_FLOW_KEY);
      userStorage.clearUserData();
    }
    notifyAuthChange(scope);
  },
};

export function subscribeToAuthChanges(callback, scope = getSessionScope()) {
  const onAuthChange = (event) => {
    if (!event.detail?.role || event.detail.role === scope) callback();
  };
  const onStorage = (event) => {
    if (event.storageArea && event.storageArea !== localStorage) return;
    if (event.key === null || event.key === sessionKey(scope)) callback();
  };
  window.addEventListener('oraya-auth-changed', onAuthChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener('oraya-auth-changed', onAuthChange);
    window.removeEventListener('storage', onStorage);
  };
}
