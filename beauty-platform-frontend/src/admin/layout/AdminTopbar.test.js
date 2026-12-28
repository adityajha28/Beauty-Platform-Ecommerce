import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AdminTopbar from './AdminTopbar';
import API from '../../services/api';
import useSession from '../../auth/hooks/useSession';

jest.mock('../../services/api', () => ({ get: jest.fn() }));
jest.mock('../services/adminApi', () => ({ listNotifications: async () => ({ unreadCount: 3 }) }));
jest.mock('../../auth/hooks/useSession', () => jest.fn());
beforeEach(() => { jest.clearAllMocks(); useSession.mockReturnValue({ token: 'admin-one' }); });
const view = () => <MemoryRouter initialEntries={['/admin/dashboard']}><AdminTopbar /></MemoryRouter>;

test('shows the signed-in admin name, email and initials', async () => {
  API.get.mockResolvedValue({ data: { user: { name: 'Aditya Jha', email: 'aditya@example.com' } } });
  render(view());
  expect(await screen.findByText('aditya@example.com')).toBeInTheDocument();
  expect(screen.getByText('Aditya Jha')).toBeInTheDocument();
  expect(screen.getByText('AJ')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Notifications, 3 unread' })).toBeVisible();
  expect(API.get).toHaveBeenCalledWith('/admin/me', expect.objectContaining({ authRole: 'admin' }));
});

test('email identifies admins whose accounts do not have a name', async () => {
  API.get.mockResolvedValue({ data: { user: { name: '', email: 'admin.local@example.com' } } });
  render(view());
  expect(await screen.findByText('admin.local@example.com')).toBeInTheDocument();
});

test('changing admin sessions hides the old identity and ignores late responses', async () => {
  let resolveOld;
  API.get.mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }));
  const { rerender } = render(view());
  useSession.mockReturnValue({ token: 'admin-two' });
  API.get.mockResolvedValue({ data: { user: { name: 'Second Admin', email: 'second@example.com' } } });
  rerender(view());
  expect(await screen.findByText('second@example.com')).toBeInTheDocument();
  await act(async () => resolveOld({ data: { user: { name: 'First Admin', email: 'first@example.com' } } }));
  expect(screen.queryByText('first@example.com')).not.toBeInTheDocument();
  expect(screen.getByText('second@example.com')).toBeInTheDocument();
});
