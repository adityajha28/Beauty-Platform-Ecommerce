import { getSessionScope, tokenStorage } from './authStorage';

// Compatibility helpers use the same role-specific session as the auth forms.
export const setAccessToken = (token, scope = getSessionScope()) =>
  tokenStorage.set(token, tokenStorage.getRefresh(scope), scope);
export const getAccessToken = (scope = getSessionScope()) => tokenStorage.getAccess(scope);
export const setRefreshToken = (token, scope = getSessionScope()) =>
  tokenStorage.set(tokenStorage.getAccess(scope), token, scope);
export const getRefreshToken = (scope = getSessionScope()) => tokenStorage.getRefresh(scope);
export const clearTokens = (scope = getSessionScope()) => tokenStorage.clear(scope);
export const removeAccessToken = clearTokens;
export const removeRefreshToken = clearTokens;
