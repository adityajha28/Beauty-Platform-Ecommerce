import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import Users from '../pages/Users/Users';
import Orders from '../pages/Orders/Orders';
import Bookings from '../pages/Bookings/Bookings';
import * as api from '../services/adminApi';
import { downloadCsv } from '../utils/csv';
import { createCsv } from '../utils/csv';

jest.mock('../services/adminApi', () => ({ getUsersDashboard: jest.fn(), getAdminCustomer: jest.fn(), listOrders: jest.fn(), listBookings: jest.fn(), updateBookingStatus: jest.fn(), updateCompensation: jest.fn(), collectBookingCash: jest.fn(), markNotificationRead: jest.fn() }));
jest.mock('../layout/AdminLayout', () => ({ children }) => <main>{children}</main>);
jest.mock('../utils/csv', () => ({ ...jest.requireActual('../utils/csv'), downloadCsv: jest.fn() }));

const address = { id: 'home', label: 'Home', isDefault: true, line1: 'Flat 302, Rose Apartments', line2: 'Civil Lines', landmark: 'Near City Mall', city: 'Nagpur', state: 'Maharashtra', pincode: '440001', instructions: 'Use east gate, third floor', phone: '+919999001234', alternatePhone: '+919999001235', recipientName: 'Delivery Recipient' };
const customer = { userId: 'user-1', customerReference: 'USR-K7M4P9TX', name: 'Aditya Test', phone: '+919876543210', email: 'aditya@example.com', addresses: [address], orderCount: 4, bookingCount: 2, createdAt: '2026-11-10T09:00:00Z' };
const record = { id: 'record-1', userId: 'user-1', createdAt: customer.createdAt, customer, address, items: [{ id: 'item-1', name: 'Facial', quantity: 2, duration: 45 }], date: '2026-11-20', slot: '09:00 AM', total: 900, paymentMethod: 'COD', paymentStatus: 'pending_cod', status: 'pending', notes: 'Call before arrival', fulfillment: { address, addressSource: 'checkout', needsConfirmation: false, phone: address.phone, alternatePhone: address.alternatePhone, recipientName: address.recipientName } };

function renderUsers(path = '/admin/users') {
  return render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/admin/users/:id?" element={<Users />} /></Routes></MemoryRouter>);
}

function renderBookings(path = '/admin/bookings') {
  return render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/admin/bookings/:id?" element={<Bookings />} /></Routes></MemoryRouter>);
}

beforeEach(() => {
  jest.clearAllMocks();
  api.getUsersDashboard.mockResolvedValue({ users: [customer], summary: { users: 1, orders: 4, bookings: 2 } });
  api.getAdminCustomer.mockResolvedValue(customer);
  api.listOrders.mockResolvedValue([record]);
  api.listBookings.mockResolvedValue([record]);
});

test('users shows persisted activity and full addresses, exports every saved address, and refreshes', async () => {
  localStorage.setItem('oraya_user_orders', JSON.stringify(new Array(99).fill({})));
  renderUsers();
  await screen.findByText('Aditya Test');
  expect(screen.getByText(/10 Nov 2026.*2:30 PM IST/)).toBeVisible();
  expect(screen.getByText('4 orders / 2 bookings')).toBeInTheDocument();
  expect(screen.getByText(/Flat 302, Rose Apartments/)).toHaveTextContent('Civil Lines, Landmark: Near City Mall, Nagpur, Maharashtra, 440001');
  fireEvent.click(screen.getByRole('link', { name: /Aditya Test/ }));
  const details = await screen.findByRole('region', { name: 'Details for Aditya Test' });
  expect(api.getAdminCustomer).toHaveBeenCalledWith(customer.customerReference);
  expect(within(details).getByText('Delivery Recipient', { exact: false })).toBeInTheDocument();
  expect(within(details).getByRole('link', { name: address.alternatePhone })).toHaveAttribute('href', 'tel:+919999001235');
  fireEvent.click(screen.getByRole('link', { name: /Back to users/ }));
  await screen.findByText('Aditya Test');
  fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
  const [filename, columns, rows] = downloadCsv.mock.calls[0];
  expect(filename).toBe('users');
  expect(createCsv(columns, rows)).toContain('Use east gate, third floor');
  api.getUsersDashboard.mockResolvedValue({ users: [{ ...customer, name: 'Updated User' }], summary: {} });
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  await screen.findByText('Updated User');
});

test('user ID search filters export and survives opening a profile and returning', async () => {
  api.getUsersDashboard.mockResolvedValue({ users: [customer, { userId: 'user-2', customerReference: 'USR-BB2345TT', name: 'Second Customer' }] });
  renderUsers();
  await screen.findByText('Second Customer');
  const search = () => screen.getByRole('searchbox', { name: 'Search by user ID' });
  const enter = value => fireEvent.change(search(), { target: { value } });
  enter('#usrk7m4');
  expect(screen.queryByText('Second Customer')).not.toBeInTheDocument();
  expect(screen.getByText('1 of 2 users')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
  const [, columns, rows] = downloadCsv.mock.calls[0];
  expect(createCsv(columns, rows)).toContain(customer.customerReference);
  expect(createCsv(columns, rows)).not.toContain('Second Customer');
  const profile = screen.getByRole('link', { name: /USR-K7M4P9TX/ });
  expect(profile).toHaveAttribute('href', '/admin/users/USR-K7M4P9TX?q=%23usrk7m4');
  fireEvent.click(profile);
  await screen.findByRole('heading', { name: customer.name });
  fireEvent.click(screen.getByRole('link', { name: /Back to users/ }));
  await screen.findByText(customer.name);
  expect(search()).toHaveValue('#usrk7m4');
  enter('user-2');
  expect(screen.getByText('Second Customer')).toBeVisible();
  enter('unknown');
  expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
  expect(screen.getByText('2 of 2 users')).toBeVisible();
});

test('user details can load directly and recover from a missing profile without loading the directory', async () => {
  api.getAdminCustomer.mockRejectedValueOnce({ response: { data: { message: 'User not found' } } });
  renderUsers('/admin/users/USR-K7M4P9TX');
  expect(await screen.findByRole('alert')).toHaveTextContent('User not found');
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  expect(await screen.findByRole('heading', { name: customer.name })).toBeVisible();
  expect(api.getUsersDashboard).not.toHaveBeenCalled();
});

test('an order notification opens the matching order after loading the dashboard', async () => {
  api.listOrders.mockResolvedValue([{ ...record, id: 'first-order' }, record]);
  render(<MemoryRouter initialEntries={['/admin/orders?order=record-1']}><Orders /></MemoryRouter>);
  const details = await screen.findByRole('region', { name: 'Order details' });
  expect(within(details).getByRole('heading', { name: 'Order #record-1' })).toBeVisible();
  fireEvent.click(within(details).getByRole('button', { name: 'Close details' }));
  expect(screen.queryByRole('region', { name: 'Order details' })).toBeNull();
});

test('orders shows dispatch details and exports full contact/address data', async () => {
  render(<MemoryRouter><Orders /></MemoryRouter>);
  await screen.findByText('Aditya Test');
  expect(screen.getByRole('columnheader', { name: 'Contact no.' })).toBeInTheDocument();
  expect(screen.getByText(/Flat 302, Rose Apartments/)).toHaveTextContent('Civil Lines');
  expect(screen.getByRole('link', { name: address.phone })).toHaveAttribute('href', 'tel:+919999001234');
  expect(screen.getByRole('link', { name: 'Find address on map' })).toHaveAttribute('href', expect.stringContaining('Flat%20302'));
  fireEvent.click(screen.getByRole('button', { name: 'Details' }));
  expect(screen.getByText('Call before arrival')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: customer.customerReference })).toHaveAttribute('href', '/admin/users/USR-K7M4P9TX');
  fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
  const [name, columns, rows] = downloadCsv.mock.calls[0];
  expect(name).toBe('orders');
  const csv = createCsv(columns, rows);
  expect(csv).toContain(customer.customerReference);
  for (const value of [address.phone, address.alternatePhone, address.line1, address.line2, address.landmark, address.city, address.state, address.pincode, address.instructions, 'Call before arrival']) expect(csv).toContain(value);
});

test('booking references match in the list, details and exported CSV', async () => {
  api.listBookings.mockResolvedValue([{ ...record, subtotal: 850.75, convenienceChargePaise: 4925, bookingReference: 'ORA-20261127-0001' }]);
  renderBookings();
  expect(await screen.findByText('#ORA-20261127-0001')).toBeInTheDocument();
  const input = screen.getByRole('searchbox', { name: 'Search by booking ID' });
  fireEvent.change(input, { target: { value: 'unknown' } });
  expect(screen.queryByText('#ORA-20261127-0001')).toBeNull();
  fireEvent.change(input, { target: { value: 'RECORD-1' } });
  expect(screen.getByText('#ORA-20261127-0001')).toBeVisible();
  fireEvent.change(input, { target: { value: '#ora-20261127' } });
  fireEvent.click(screen.getByRole('link', { name: /#ORA-20261127/ }));
  expect(screen.getByRole('heading', { name: 'Booking #ORA-20261127-0001' })).toBeVisible();
  expect(screen.getByRole('link', { name: customer.customerReference })).toHaveAttribute('href', '/admin/users/USR-K7M4P9TX');
  expect(screen.getByText('Convenience charge (travel)').nextSibling).toHaveTextContent('₹49.25');
  expect(screen.getByRole('link', { name: address.phone })).toHaveAttribute('href', 'tel:+919999001234');
  expect(screen.getByRole('link', { name: 'Find address on map' })).toBeVisible();
  expect(screen.getByText('Call before arrival')).toBeVisible();
  expect(screen.getByText(/20 Nov 2026.*09:00 AM IST/)).toBeVisible();
  expect(screen.getByText(/Created 10 Nov 2026.*2:30 PM IST/)).toBeVisible();
  fireEvent.click(screen.getByRole('link', { name: 'Back to bookings' }));
  expect(screen.getByRole('searchbox')).toHaveValue('#ora-20261127');
  fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
  const [, columns, rows] = downloadCsv.mock.calls[0];
  const csv = createCsv(columns, rows);
  expect(csv).toContain('Booking reference');
  expect(csv).toContain('Convenience charge (INR)');
  expect(csv).toContain('49.25');
  expect(csv).toContain('ORA-20261127-0001');
});

test('a manual cancellation reason appears in the bookings list, export and payment details', async () => {
  api.listBookings.mockResolvedValue([{ ...record, status: 'cancelled', prepaymentPlan: true,
    cancellation: { actorRole: 'customer', reasonCode: 'other', reason: 'Delayed train', cancellationFeePaise: 10000, refundPaise: 15000 } }]);
  renderBookings();
  expect(await screen.findByText(/Delayed train/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
  const [, columns, rows] = downloadCsv.mock.calls[0];
  expect(createCsv(columns, rows)).toContain('"customer","Delayed train","100","150"');
  fireEvent.click(screen.getByRole('link', { name: /#record-1/ }));
  expect(screen.getByText(/Delayed train/)).toBeVisible();
  expect(screen.getByText(/Cancellation fee · ₹100.00/)).toBeVisible();
  expect(screen.getByText(/Online refund · ₹150.00/)).toBeVisible();
});

test('focus refreshes server data and an API failure is visible without offering a stale export', async () => {
  render(<MemoryRouter><Orders /></MemoryRouter>);
  await screen.findByText('Aditya Test');
  api.listOrders.mockRejectedValue({ response: { data: { message: 'Server unavailable' } } });
  await act(async () => window.dispatchEvent(new Event('focus')));
  expect(screen.getByRole('alert')).toHaveTextContent('Server unavailable');
  expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
});

test('legacy profile addresses are clearly marked for confirmation', async () => {
  api.listOrders.mockResolvedValue([{ ...record, fulfillment: { ...record.fulfillment, addressSource: 'profile', needsConfirmation: true } }]);
  render(<MemoryRouter><Orders /></MemoryRouter>);
  expect(await screen.findByText('Current profile address; confirm with customer before dispatch.')).toBeInTheDocument();
});

test('booking status updates refresh the dashboard', async () => {
  api.updateBookingStatus.mockResolvedValue({});
  renderBookings('/admin/bookings/record-1');
  const status = await screen.findByRole('combobox', { name: 'Status for record-1' });
  api.listBookings.mockResolvedValue([{ ...record, status: 'confirmed' }]);
  fireEvent.change(status, { target: { value: 'confirmed' } });
  expect(api.updateBookingStatus).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Approve booking' }));
  await screen.findByText('Confirmed', { selector: 'span' });
  expect(api.updateBookingStatus).toHaveBeenCalledWith('record-1', 'confirmed');
});

test('admin can approve, track cash collection, start and complete a prepaid booking in its management panel', async () => {
  const b = { ...record, prepaymentPlan: true, version: 3, status: 'awaiting_approval',
    paymentMethod: 'RAZORPAY', totalPaise: 90000, paidOnlinePaise: 22500, paidCashPaise: 0, balancePaise: 67500 };
  api.listBookings.mockImplementation(async () => [{ ...b }]);
  api.updateBookingStatus.mockImplementation(async (id, status, version) => {
    expect(id).toBe(b.id); expect(version).toBe(b.version);
    b.status = status; b.version++;
  });
  api.collectBookingCash.mockImplementation(async () => { b.paidCashPaise = b.balancePaise; b.balancePaise = 0; b.version++; });
  const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
  try {
    renderBookings();
    fireEvent.click(await screen.findByRole('link', { name: /#record-1/ }));
    expect(screen.getByRole('button', { name: 'Reschedule appointment' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Decline booking' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Approve booking' }));
    const approval = screen.getByRole('dialog', { name: 'Approve this booking?' });
    expect(api.updateBookingStatus).not.toHaveBeenCalled();
    fireEvent.click(within(approval).getByRole('button', { name: 'Approve booking' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mark professional arrived' }));
    expect(await screen.findByRole('button', { name: 'Start service' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Mark cash payment received/ }));
    await screen.findAllByText('Payment received in cash');
    expect(api.collectBookingCash).toHaveBeenCalledWith(b.id);
    fireEvent.click(screen.getByRole('button', { name: 'Start service' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mark service completed' }));
    await within(screen.getByRole('region', { name: 'Booking details' })).findByText('Completed');
  } finally { confirm.mockRestore(); }
});

test('decline requires confirmation on a directly opened booking', async () => {
  api.listBookings.mockResolvedValue([{ ...record, status: 'awaiting_approval', prepaymentPlan: true, version: 2 }]);
  renderBookings('/admin/bookings/record-1');
  const decline = await screen.findByRole('button', { name: 'Decline booking' });
  fireEvent.click(decline);
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Go back' }));
  expect(api.updateBookingStatus).not.toHaveBeenCalled();
  fireEvent.click(decline);
  await act(async () => fireEvent.click(within(screen.getByRole('dialog', { name: 'Decline this booking?' })).getByRole('button', { name: 'Decline booking' })));
  expect(api.updateBookingStatus).toHaveBeenCalledWith('record-1', 'cancelled', 2);
});

test('admin confirms the full breakdown, claims compensation and records a separate transfer', async () => {
  const quote = { refundPaise: 25000, cashRefundPaise: 0, compensationPaise: 10000 };
  const b = { ...record, prepaymentPlan: true, version: 2, status: 'confirmed', adminCancellation: quote };
  api.listBookings.mockImplementation(async () => [{ ...b }]);
  api.updateBookingStatus.mockImplementation(async () => {
    b.version++; b.status = 'cancelled'; b.compensation = { amountPaise: 10000, status: 'pending' };
  });
  api.updateCompensation.mockImplementation(async (id, version, action, reference) => {
    b.version++;
    b.compensation = { ...b.compensation, assignedToMe: true, status: action === 'claim' ? 'claimed' : 'paid', reference };
  });
  renderBookings('/admin/bookings/record-1');
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel booking' }));
  const modal = screen.getByRole('dialog');
  expect(modal).toHaveTextContent('Total due · ₹350.00');
  await act(async () => fireEvent.click(within(modal).getByRole('button', { name: 'Cancel booking' })));
  expect(api.updateBookingStatus).toHaveBeenCalledWith('record-1', 'cancelled', 2, quote);
  await act(async () => fireEvent.click(screen.getByText('Claim compensation payout')));
  const button = screen.getByText('Record compensation payment');
  expect(button).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Transfer reference'), { target: { value: 'UTR123456' } });
  fireEvent.click(button);
  await act(async () => fireEvent.click(screen.getByText('Confirm payment record')));
  expect(api.updateCompensation).toHaveBeenCalledWith('record-1', 4, 'settle', 'UTR123456');
  expect(screen.getByText(/Paid separately from the refund/)).toBeInTheDocument();
  expect(screen.queryByText('Claim compensation payout')).toBeNull();
});
