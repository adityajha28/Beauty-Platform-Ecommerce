import { act, fireEvent, render, screen, within } from '@testing-library/react';
import Users from '../pages/Users/Users';
import Orders from '../pages/Orders/Orders';
import Bookings from '../pages/Bookings/Bookings';
import * as api from '../services/adminApi';
import { downloadCsv } from '../utils/csv';
import { createCsv } from '../utils/csv';

jest.mock('../services/adminApi', () => ({ getUsersDashboard: jest.fn(), listOrders: jest.fn(), listBookings: jest.fn(), updateBookingStatus: jest.fn(), markNotificationRead: jest.fn() }));
jest.mock('../layout/AdminLayout', () => ({ children }) => <main>{children}</main>);
jest.mock('../utils/csv', () => ({ ...jest.requireActual('../utils/csv'), downloadCsv: jest.fn() }));

const address = { id: 'home', label: 'Home', isDefault: true, line1: 'Flat 302, Rose Apartments', line2: 'Civil Lines', landmark: 'Near City Mall', city: 'Nagpur', state: 'Maharashtra', pincode: '440001', instructions: 'Use east gate, third floor', phone: '+919999001234', alternatePhone: '+919999001235', recipientName: 'Delivery Recipient' };
const customer = { userId: 'user-1', name: 'Aditya Test', phone: '+919876543210', email: 'aditya@example.com', addresses: [address], orderCount: 4, bookingCount: 2, createdAt: '2026-11-10T09:00:00Z' };
const record = { id: 'record-1', userId: 'user-1', createdAt: customer.createdAt, customer, address, items: [{ id: 'item-1', name: 'Facial', quantity: 2, duration: 45 }], date: '2026-11-20', slot: '09:00 AM', total: 900, paymentMethod: 'COD', paymentStatus: 'pending_cod', status: 'pending', notes: 'Call before arrival', fulfillment: { address, addressSource: 'checkout', needsConfirmation: false, phone: address.phone, alternatePhone: address.alternatePhone, recipientName: address.recipientName } };

beforeEach(() => {
  jest.clearAllMocks();
  api.getUsersDashboard.mockResolvedValue({ users: [customer], summary: { users: 1, orders: 4, bookings: 2 } });
  api.listOrders.mockResolvedValue([record]);
  api.listBookings.mockResolvedValue([record]);
});

test('users shows persisted activity and full addresses, exports every saved address, and refreshes', async () => {
  localStorage.setItem('oraya_user_orders', JSON.stringify(new Array(99).fill({})));
  render(<Users />);
  await screen.findByText('Aditya Test');
  expect(screen.getByText('4 orders / 2 bookings')).toBeInTheDocument();
  expect(screen.getByText(/Flat 302, Rose Apartments/)).toHaveTextContent('Civil Lines, Landmark: Near City Mall, Nagpur, Maharashtra, 440001');
  fireEvent.click(screen.getByRole('button', { name: 'View details' }));
  const details = screen.getByRole('region', { name: 'Details for Aditya Test' });
  expect(within(details).getByText('Delivery Recipient', { exact: false })).toBeInTheDocument();
  expect(within(details).getByRole('link', { name: address.alternatePhone })).toHaveAttribute('href', 'tel:+919999001235');
  fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
  const [filename, columns, rows] = downloadCsv.mock.calls[0];
  expect(filename).toBe('users');
  expect(createCsv(columns, rows)).toContain('Use east gate, third floor');
  api.getUsersDashboard.mockResolvedValue({ users: [{ ...customer, name: 'Updated User' }], summary: {} });
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  await screen.findByText('Updated User');
});

test.each([[Orders, 'orders'], [Bookings, 'bookings']])('%s shows dispatch details and exports full contact/address data', async (Page, filename) => {
  render(<Page />);
  await screen.findByText('Aditya Test');
  expect(screen.getByRole('columnheader', { name: 'Contact no.' })).toBeInTheDocument();
  expect(screen.getByText(/Flat 302, Rose Apartments/)).toHaveTextContent('Civil Lines');
  expect(screen.getByRole('link', { name: address.phone })).toHaveAttribute('href', 'tel:+919999001234');
  expect(screen.getByRole('link', { name: 'Find address on map' })).toHaveAttribute('href', expect.stringContaining('Flat%20302'));
  fireEvent.click(screen.getByRole('button', { name: 'Details' }));
  expect(screen.getByText('Call before arrival')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
  const [name, columns, rows] = downloadCsv.mock.calls[0];
  expect(name).toBe(filename);
  const csv = createCsv(columns, rows);
  for (const value of [address.phone, address.alternatePhone, address.line1, address.line2, address.landmark, address.city, address.state, address.pincode, address.instructions, 'Call before arrival']) expect(csv).toContain(value);
});

test('focus refreshes server data and an API failure is visible without offering a stale export', async () => {
  render(<Orders />);
  await screen.findByText('Aditya Test');
  api.listOrders.mockRejectedValue({ response: { data: { message: 'Server unavailable' } } });
  await act(async () => window.dispatchEvent(new Event('focus')));
  expect(screen.getByRole('alert')).toHaveTextContent('Server unavailable');
  expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
});

test('legacy profile addresses are clearly marked for confirmation', async () => {
  api.listOrders.mockResolvedValue([{ ...record, fulfillment: { ...record.fulfillment, addressSource: 'profile', needsConfirmation: true } }]);
  render(<Orders />);
  expect(await screen.findByText('Current profile address; confirm with customer before dispatch.')).toBeInTheDocument();
});

test('booking status updates refresh the dashboard', async () => {
  api.updateBookingStatus.mockResolvedValue({});
  render(<Bookings />);
  const status = await screen.findByRole('combobox', { name: 'Status for record-1' });
  api.listBookings.mockResolvedValue([{ ...record, status: 'confirmed' }]);
  fireEvent.change(status, { target: { value: 'confirmed' } });
  await screen.findByRole('combobox', { name: 'Status for record-1' });
  expect(api.updateBookingStatus).toHaveBeenCalledWith('record-1', 'confirmed');
});
