import axios from 'axios';
import { getSessionScope, tokenStorage } from '../utils/authStorage';

const API = axios.create({
  baseURL: process.env.REACT_APP_API_URL || (process.env.NODE_ENV === 'production' ? `${window.location.origin}/api` : 'http://localhost:5000/api'),
  headers: { 'Content-Type': 'application/json' },
});

function isPublicAuthRequest(url = '') {
  return /\/auth\/(admin\/(login|forgot-password|reset-password)|customer\/(send-otp|verify-otp|register)|refresh-token|logout)/.test(url);
}

function requestScope(config) {
  if (config.authRole) return config.authRole;
  const path = new URL(config.url || '', `${API.defaults.baseURL}/`).pathname.replace(/^\/api(?=\/)/, '');
  return /^\/(admin|auth\/admin)(\/|$)/.test(path) ? 'admin' : 'customer';
}

function clearSessionAndRedirect(scope) {
  tokenStorage.clear(scope);
  // Background customer requests must not navigate an administrator's page.
  if (getSessionScope() !== scope) return;
  if (scope === 'admin') {
    const path = window.location.pathname + window.location.search;
    window.location.href = `/admin/login?redirect=${encodeURIComponent(path)}`;
  } else {
    window.location.href = '/auth?mode=login';
  }
}

const refreshes = new Map();

function refreshSession(scope, refreshToken) {
  const pending = refreshes.get(scope);
  if (pending?.refreshToken === refreshToken) return pending.promise;
  const promise = (async () => {
    const response = await axios.post(`${API.defaults.baseURL}/auth/refresh-token`, { refreshToken });
    // A logout or a new login while refreshing must not restore the old session.
    if (tokenStorage.getRefresh(scope) !== refreshToken) throw new Error('Session changed');
    const { accessToken, refreshToken: nextRefreshToken } = response.data;
    tokenStorage.set(accessToken, nextRefreshToken || refreshToken, scope);
    return accessToken;
  })();
  refreshes.set(scope, { refreshToken, promise });
  promise.finally(() => {
    if (refreshes.get(scope)?.promise === promise) refreshes.delete(scope);
  }).catch(() => {});
  return promise;
}

API.interceptors.request.use((config) => {
  const scope = requestScope(config);
  const session = tokenStorage.getSession(scope);
  config.authRole = scope;
  config._authAccess = session?.accessToken || null;
  config._authRefresh = session?.refreshToken || null;
  if (session?.accessToken) config.headers.Authorization = `Bearer ${session.accessToken}`;
  else delete config.headers.Authorization;
  return config;
});

API.interceptors.response.use(
  (response) => response,
  async (error) => {
    const request = error.config || {};
    if (error.response?.status !== 401 || request._retry || request.skipAuthRedirect || isPublicAuthRequest(request.url)) {
      return Promise.reject(error);
    }
    const scope = request.authRole || requestScope(request);
    const refreshToken = request._authRefresh;
    // Never retry a failed request as an account that logged in afterwards.
    if (tokenStorage.getRefresh(scope) !== refreshToken) return Promise.reject(error);
    request._retry = true;
    try {
      if (!refreshToken) throw new Error('No refresh token');
      const token = await refreshSession(scope, refreshToken);
      if (tokenStorage.getAccess(scope) !== token) return Promise.reject(error);
      return API(request);
    } catch {
      if (tokenStorage.getAccess(scope) === request._authAccess && tokenStorage.getRefresh(scope) === refreshToken) {
        clearSessionAndRedirect(scope);
      }
      return Promise.reject(error);
    }
  }
);

export default API;
