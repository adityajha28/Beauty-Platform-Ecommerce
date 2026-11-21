import axios from 'axios';
import { waitFor } from '@testing-library/react';
import API from './api';
import authService from '../auth/services/authService';
import { tokenStorage } from '../utils/authStorage';
import { userStorage } from '../utils/userStorage';

jest.mock('axios', () => jest.requireActual('axios/dist/node/axios.cjs'));

const token = (role, id = 'access') => `header.${btoa(JSON.stringify({ role, userType: role, jti: id }))}.signature`;
const login = (role, id = 'access') => tokenStorage.set(token(role, id), token(role, `${id}-refresh`), role);
const ok = (config) => ({ status: 200, statusText: 'OK', headers: {}, config, data: {} });
const unauthorized = (config) => new axios.AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, {}, { ...ok(config), status: 401 });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState({}, '', '/');
  login('customer');
  login('admin');
  API.defaults.adapter = jest.fn(async (config) => ok(config));
});

afterEach(() => jest.restoreAllMocks());

test('selects credentials by API endpoint even while the other role is open', async () => {
  await API.get('/admin/products');
  expect(API.defaults.adapter.mock.calls[0][0].headers.Authorization).toBe(`Bearer ${token('admin')}`);
  window.history.replaceState({}, '', '/admin/dashboard');
  await API.get('/users/me');
  expect(API.defaults.adapter.mock.calls[1][0].headers.Authorization).toBe(`Bearer ${token('customer')}`);
});

test.each(['customer', 'admin'])('%s logout sends its refresh token and preserves the other login', async (role) => {
  userStorage.setProfile({ name: 'Aditya Jha' });
  await authService.logout(role);
  const request = API.defaults.adapter.mock.calls[0][0];
  expect(JSON.parse(request.data).refreshToken).toBe(token(role, 'access-refresh'));
  expect(request.headers.Authorization).toBeUndefined();
  expect(tokenStorage.isLoggedIn(role)).toBe(false);
  expect(tokenStorage.isLoggedIn(role === 'admin' ? 'customer' : 'admin')).toBe(true);
  if (role === 'admin') expect(userStorage.getDisplayName()).toBe('Aditya Jha');
});

test.each(['customer', 'admin'])('refreshes only the failed %s session and retries with its token', async (role) => {
  const otherRole = role === 'admin' ? 'customer' : 'admin';
  jest.spyOn(axios, 'post').mockResolvedValue({ data: { accessToken: token(role, 'new'), refreshToken: token(role, 'new-refresh') } });
  API.defaults.adapter.mockImplementation(async (config) => {
    if (!config._retry) throw unauthorized(config);
    expect(config.headers.Authorization).toBe(`Bearer ${token(role, 'new')}`);
    return ok(config);
  });
  await API.get(role === 'admin' ? '/admin/services' : '/bookings/me');
  expect(axios.post).toHaveBeenCalledWith(expect.stringContaining('/auth/refresh-token'), { refreshToken: token(role, 'access-refresh') });
  expect(tokenStorage.getAccess(otherRole)).toBe(token(otherRole));
  expect(tokenStorage.getAccess(role)).toBe(token(role, 'new'));
});

test('parallel requests share one refresh for their role', async () => {
  jest.spyOn(axios, 'post').mockResolvedValue({ data: { accessToken: token('admin', 'new') } });
  API.defaults.adapter.mockImplementation(async (config) => {
    if (!config._retry) throw unauthorized(config);
    return ok(config);
  });
  await Promise.all([API.get('/admin/services'), API.get('/admin/products')]);
  expect(axios.post).toHaveBeenCalledTimes(1);
  expect(tokenStorage.getAccess('customer')).toBe(token('customer'));
});

test('a failed customer refresh preserves admin credentials and the admin page', async () => {
  window.history.replaceState({}, '', '/admin/dashboard');
  jest.spyOn(axios, 'post').mockRejectedValue(new Error('Expired customer session'));
  API.defaults.adapter.mockImplementation(async (config) => { throw unauthorized(config); });
  await expect(API.get('/users/me')).rejects.toThrow('Unauthorized');
  expect(tokenStorage.isLoggedIn('customer')).toBe(false);
  expect(tokenStorage.getAccess('admin')).toBe(token('admin'));
  expect(window.location.pathname).toBe('/admin/dashboard');
});

test('a refresh completing after logout cannot resurrect the old session', async () => {
  let completeRefresh;
  jest.spyOn(axios, 'post').mockImplementation(() => new Promise((resolve) => { completeRefresh = resolve; }));
  API.defaults.adapter.mockImplementation(async (config) => { throw unauthorized(config); });
  const request = API.get('/admin/services');
  const failure = expect(request).rejects.toThrow('Unauthorized');
  await waitFor(() => expect(axios.post).toHaveBeenCalledTimes(1));
  tokenStorage.clear('admin');
  completeRefresh({ data: { accessToken: token('admin', 'late'), refreshToken: token('admin', 'late-refresh') } });
  await failure;
  expect(tokenStorage.isLoggedIn('admin')).toBe(false);
  expect(tokenStorage.isLoggedIn('customer')).toBe(true);
});

test('a refresh completing after a new login cannot overwrite the new account', async () => {
  let completeRefresh;
  jest.spyOn(axios, 'post').mockImplementation(() => new Promise((resolve) => { completeRefresh = resolve; }));
  API.defaults.adapter.mockImplementation(async (config) => { throw unauthorized(config); });
  const request = API.get('/admin/services');
  const failure = expect(request).rejects.toThrow('Unauthorized');
  await waitFor(() => expect(axios.post).toHaveBeenCalledTimes(1));
  login('admin', 'new-account');
  completeRefresh({ data: { accessToken: token('admin', 'late'), refreshToken: token('admin', 'late-refresh') } });
  await failure;
  expect(tokenStorage.getAccess('admin')).toBe(token('admin', 'new-account'));
});
