import { subscribeToAuthChanges, tokenStorage } from './authStorage';
import { userStorage } from './userStorage';

const token = (role, id = 'access') => `header.${btoa(JSON.stringify({ role, userType: role, userId: `${role}-id`, jti: id }))}.signature`;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState({}, '', '/');
});

test('customer and admin logins coexist across storefront and admin navigation', () => {
  userStorage.setProfile({ name: 'Aditya Jha' });
  tokenStorage.set(token('customer'), token('customer', 'refresh'), 'customer');
  tokenStorage.set(token('admin'), token('admin', 'refresh'), 'admin');
  expect(tokenStorage.getRole()).toBe('customer');
  expect(tokenStorage.getAccess()).toBe(token('customer'));
  window.history.replaceState({}, '', '/admin/dashboard');
  expect(tokenStorage.getRole()).toBe('admin');
  expect(tokenStorage.getAccess()).toBe(token('admin'));
  expect(userStorage.getDisplayName()).toBe('Aditya Jha');
});

test('admin logout preserves customer tokens, profile, and onboarding data', () => {
  tokenStorage.set(token('customer'), token('customer', 'refresh'), 'customer');
  tokenStorage.set(token('admin'), token('admin', 'refresh'), 'admin');
  userStorage.setProfile({ name: 'Aditya Jha' });
  userStorage.setOnboardingDone(true);
  tokenStorage.clear('admin');
  expect(tokenStorage.isLoggedIn('admin')).toBe(false);
  expect(tokenStorage.getRefresh('customer')).toBe(token('customer', 'refresh'));
  expect(userStorage.getDisplayName()).toBe('Aditya Jha');
  expect(userStorage.isOnboardingDone()).toBe(true);
});

test('customer logout clears customer data while preserving admin login', () => {
  tokenStorage.set(token('customer'), token('customer', 'refresh'), 'customer');
  tokenStorage.set(token('admin'), token('admin', 'refresh'), 'admin');
  userStorage.setProfile({ name: 'Aditya Jha' });
  tokenStorage.clear('customer');
  expect(tokenStorage.isLoggedIn('customer')).toBe(false);
  expect(userStorage.getProfile()).toBeNull();
  expect(tokenStorage.getAccess('admin')).toBe(token('admin'));
});

test.each(['customer', 'admin'])('migrates a legacy %s JWT according to its claims, not the old role label', (role) => {
  localStorage.setItem('bb_access_token', token(role));
  localStorage.setItem('bb_refresh_token', token(role, 'refresh'));
  localStorage.setItem('bb_role', role === 'admin' ? 'customer' : 'admin');
  expect(tokenStorage.getRole(role)).toBe(role);
  expect(tokenStorage.getAccess(role === 'admin' ? 'customer' : 'admin')).toBeNull();
  expect(localStorage.getItem('bb_access_token')).toBeNull();
});

test('rejects a token stored under the other role and malformed stored sessions', () => {
  expect(() => tokenStorage.set(token('admin'), token('admin', 'refresh'), 'customer')).toThrow();
  localStorage.setItem('bb_customer_session', JSON.stringify({ accessToken: token('admin') }));
  expect(tokenStorage.isLoggedIn('customer')).toBe(false);
  localStorage.setItem('bb_customer_session', 'invalid JSON');
  expect(tokenStorage.isLoggedIn('customer')).toBe(false);
});

test('a new admin login preserves and migrates an existing legacy customer session', () => {
  localStorage.setItem('access_token', token('customer'));
  localStorage.setItem('refresh_token', token('customer', 'refresh'));
  tokenStorage.set(token('admin'), token('admin', 'refresh'), 'admin');
  expect(tokenStorage.getAccess('customer')).toBe(token('customer'));
  expect(tokenStorage.getAccess('admin')).toBe(token('admin'));
});

test('same-tab and cross-tab changes notify only the matching session', () => {
  const customerChanged = jest.fn();
  const adminChanged = jest.fn();
  const stopCustomer = subscribeToAuthChanges(customerChanged, 'customer');
  const stopAdmin = subscribeToAuthChanges(adminChanged, 'admin');
  try {
    tokenStorage.set(token('admin'), token('admin', 'refresh'), 'admin');
    expect(adminChanged).toHaveBeenCalledTimes(1);
    expect(customerChanged).not.toHaveBeenCalled();
    window.dispatchEvent(new StorageEvent('storage', { key: 'bb_admin_session', storageArea: localStorage }));
    expect(adminChanged).toHaveBeenCalledTimes(2);
    expect(customerChanged).not.toHaveBeenCalled();
    window.dispatchEvent(new StorageEvent('storage', { key: 'bb_customer_session', storageArea: localStorage }));
    expect(customerChanged).toHaveBeenCalledTimes(1);
  } finally {
    stopCustomer();
    stopAdmin();
  }
});
