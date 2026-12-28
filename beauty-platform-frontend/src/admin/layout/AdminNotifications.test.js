import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import AdminNotifications from './AdminNotifications';
import API from '../../services/api';

jest.mock('../../services/api', () => ({ get: jest.fn(), patch: jest.fn() }));

const booking = {
  id: 'alert-1', type: 'booking', title: 'Booking awaiting approval', createdAt: '2026-12-24T09:00:00Z',
  payload: { id: 'bkg_1' }, read: false, details: { bookingReference: 'ORA-20261224-0012', name: 'Test Customer',
    items: [{ name: 'Facial', quantity: 1 }], date: '2026-12-28', slot: '11:00 AM', total: 800, paymentStatus: 'partially_paid' },
};
const order = { id: 'alert-2', title: 'New order', type: 'order', payload: { id: 'ord_1' }, read: true,
  details: { items: [{ name: 'Serum', quantity: 2 }], total: 475, paymentMethod: 'COD' } };
const review = { id: 'alert-3', title: 'New review', type: 'review', payload: { id: 'review-1' }, read: false,
  details: { name: 'Reviewer', targetName: 'Facial', rating: 5, feedback: 'Excellent service' } };

function Location() {
  const { pathname, search } = useLocation();
  return <div data-testid="location">{pathname + search}</div>;
}
let rows;
beforeEach(() => {
  rows = [booking, order, review].map(row => ({ ...row }));
  jest.resetAllMocks();
  API.get.mockImplementation(async (url, { params }) => {
    const unreadCount = rows.filter(row => !row.read).length;
    const notifications = rows.filter(row => params.filter === 'all' || row.read === (params.filter === 'read'));
    return { data: params.summary ? { unreadCount } : { unreadCount, notifications: notifications.map(row => ({ ...row })) } };
  });
  API.patch.mockImplementation(async (url, { read }) => {
    rows.find(row => url.endsWith('/' + row.id + '/read')).read = read;
  });
});
async function openPanel() {
  render(<MemoryRouter initialEntries={['/admin/products']}><AdminNotifications /><Location /></MemoryRouter>);
  const bell = await screen.findByRole('button', { name: 'Notifications, 2 unread' });
  expect(API.get).toHaveBeenCalledWith('/admin/notifications', { params: { summary: true } });
  bell.focus();
  fireEvent.click(bell);
  const panel = screen.getByRole('dialog', { name: 'Notifications' });
  await within(panel).findByText('Booking #ORA-20261224-0012');
  return panel;
}

test('shows the latest details without leaving the current page or reading alerts, restores focus on Escape', async () => {
  const panel = await openPanel();
  expect(screen.getByTestId('location')).toHaveTextContent('/admin/products');
  expect(within(panel).getByText(/11:00 AM IST/)).toBeVisible();
  expect(within(panel).getByText(/₹800.*partially paid/)).toBeVisible();
  expect(within(panel).getByText('Order #ord_1')).toBeVisible();
  expect(within(panel).getByText('Serum × 2')).toBeVisible();
  expect(within(panel).getByText(/5\/5 stars/)).toBeVisible();
  expect(within(panel).getByText(/Excellent service/)).toBeVisible();
  expect(API.patch).not.toHaveBeenCalled();
  await act(async () => { fireEvent.keyDown(document, { key: 'Escape' }); });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Notifications, 2 unread' })).toHaveFocus();
});

test('filters and updates the unread badge in both directions, leaving failed changes retryable', async () => {
  const panel = await openPanel();
  fireEvent.click(within(panel).getByRole('button', { name: 'Unread (2)' }));
  await waitFor(() => expect(screen.queryByText('Order #ord_1')).not.toBeInTheDocument());
  const card = (await screen.findByText(booking.title)).closest('article');
  API.patch.mockRejectedValueOnce(new Error('offline'));
  fireEvent.click(within(card).getByRole('button', { name: 'Mark read' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not update');
  fireEvent.click(within(card).getByRole('button', { name: 'Mark read' }));
  expect(await screen.findByRole('button', { name: 'Unread (1)' })).toBeVisible();
  expect(screen.queryByText(booking.title)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Read' }));
  const readCard = (await screen.findByText(booking.title)).closest('article');
  fireEvent.click(within(readCard).getByRole('button', { name: 'Mark unread' }));
  expect(await screen.findByRole('button', { name: 'Unread (2)' })).toBeVisible();
  expect(API.patch).toHaveBeenLastCalledWith('/admin/notifications/alert-1/read', { read: false });
});

test.each([
  ['booking', '/admin/bookings/bkg_1', 'alert-1'],
  ['order', '/admin/orders?order=ord_1', null],
  ['review', '/admin/reviews?review=review-1', 'alert-3'],
])('opens the specific %s and only marks unread alerts read', async (type, path, id) => {
  await openPanel();
  fireEvent.click(screen.getByRole('button', { name: 'View ' + type }));
  await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(path));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  if (id) expect(API.patch).toHaveBeenCalledWith('/admin/notifications/' + id + '/read', { read: true });
  else expect(API.patch).not.toHaveBeenCalled();
});

test('retains the message and read controls if a linked record was deleted', async () => {
  rows[1].details = null;
  rows[1].message = 'Original order summary';
  const panel = await openPanel();
  const card = within(panel).getByText('Original order summary').closest('article');
  expect(within(card).getByText('Record unavailable')).toBeVisible();
  expect(within(card).getByRole('button', { name: 'Mark unread' })).toBeEnabled();
  expect(within(card).queryByRole('button', { name: 'View order' })).toBeNull();
});

test('refreshes the badge on focus even when the panel is closed', async () => {
  await openPanel();
  fireEvent.click(screen.getByRole('button', { name: 'Close Notifications' }));
  rows.forEach(row => { row.read = true; });
  fireEvent.focus(window);
  expect(await screen.findByRole('button', { name: 'Notifications, 0 unread' })).toBeVisible();
  expect(document.querySelector('.admin-notif-badge')).toBeNull();
});
