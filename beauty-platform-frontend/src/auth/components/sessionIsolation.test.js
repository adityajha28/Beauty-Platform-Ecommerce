import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import AdminRoute from './AdminRoute';
import ProtectedRoute from './ProtectedRoute';
import useSession from '../hooks/useSession';
import { tokenStorage } from '../../utils/authStorage';
import { userStorage } from '../../utils/userStorage';
import AdminTopbar from '../../admin/layout/AdminTopbar';
import API from '../../services/api';

jest.mock('axios', () => jest.requireActual('axios/dist/node/axios.cjs'));

const token = (role) => `header.${btoa(JSON.stringify({ role, userType: role }))}.signature`;
const login = (role) => tokenStorage.set(token(role), token(role), role);

function CustomerIdentity() {
  const { role } = useSession('customer');
  return <div>{userStorage.getDisplayName()} ({role})</div>;
}

function renderRoute(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/account" element={<ProtectedRoute><CustomerIdentity /></ProtectedRoute>} />
        <Route path="/admin/dashboard" element={<AdminRoute><div>Admin dashboard</div></AdminRoute>} />
        <Route path="/auth" element={<div>Customer login</div>} />
        <Route path="/admin/login" element={<div>Admin login</div>} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

test('Aditya remains a customer in an open tab after admin login and logout', () => {
  userStorage.setProfile({ name: 'Aditya Jha' });
  login('customer');
  renderRoute('/account');
  expect(screen.getByText('Aditya Jha (customer)')).toBeInTheDocument();
  act(() => login('admin'));
  expect(screen.getByText('Aditya Jha (customer)')).toBeInTheDocument();
  act(() => tokenStorage.clear('admin'));
  expect(screen.getByText('Aditya Jha (customer)')).toBeInTheDocument();
});

test('an admin session alone cannot authorize a customer route', () => {
  login('admin');
  renderRoute('/account');
  expect(screen.getByText('Customer login')).toBeInTheDocument();
});

test('a customer session alone cannot authorize an admin route', () => {
  login('customer');
  renderRoute('/admin/dashboard');
  expect(screen.getByText('Admin login')).toBeInTheDocument();
});

test('customer logout in another tab updates the open customer route without clearing admin', () => {
  login('customer');
  login('admin');
  renderRoute('/account');
  act(() => {
    localStorage.removeItem('bb_customer_session');
    window.dispatchEvent(new StorageEvent('storage', { key: 'bb_customer_session', storageArea: localStorage }));
  });
  expect(screen.getByText('Customer login')).toBeInTheDocument();
  expect(tokenStorage.isLoggedIn('admin')).toBe(true);
});

test('the admin sign-out button leaves the customer account intact', async () => {
  login('customer');
  login('admin');
  userStorage.setProfile({ name: 'Aditya Jha' });
  API.defaults.adapter = async (config) => ({ status: 200, statusText: 'OK', headers: {}, data: {}, config });
  render(
    <MemoryRouter initialEntries={['/admin/dashboard']}>
      <Routes>
        <Route path="/admin/dashboard" element={<AdminRoute><AdminTopbar /></AdminRoute>} />
        <Route path="/admin/login" element={<div>Admin login</div>} />
      </Routes>
    </MemoryRouter>
  );
  fireEvent.click(screen.getByRole('button', { name: 'Sign out of admin' }));
  expect(await screen.findByText('Admin login')).toBeInTheDocument();
  expect(tokenStorage.isLoggedIn('admin')).toBe(false);
  expect(tokenStorage.isLoggedIn('customer')).toBe(true);
  expect(userStorage.getDisplayName()).toBe('Aditya Jha');
});
