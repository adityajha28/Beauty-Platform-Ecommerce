import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Activity from './Activity';
import API from '../../services/api';
jest.mock('../../services/api', () => ({ get: jest.fn() }));
jest.mock('../../auth/hooks/useSession', () => () => ({ token: 'customer' }));
jest.mock('../../components/Navbar/Navbar', () => () => null);
jest.mock('../../components/BottomNav/BottomNav', () => () => null);
jest.mock('../../components/reviews/ReviewExperience', () => ({ ...jest.requireActual('../../components/reviews/ReviewExperience'), ReviewButton: () => <button>Review</button> }));
const record = { id: 'record-1', status: 'pending', paymentStatus: 'pending_cod', paymentMethod: 'COD', serviceName: 'Gold Facial', date: '2026-12-01', slot: '09:00 AM', total: 500, subtotal: 500, customer: { name: 'Aditya' }, address: { line1: 'Flat 302', city: 'Nagpur', pincode: '440001', instructions: 'East gate' }, items: [{ id: 'svc', name: 'Gold Facial', quantity: 1, price: 500 }] };
beforeEach(() => jest.clearAllMocks());
test('booking list provides a dedicated details link and search', async () => {
  API.get.mockResolvedValue({ data: { bookings: [{ ...record, bookingReference: 'ORA-20261127-0001' }] } });
  render(<MemoryRouter><Activity type="booking" /></MemoryRouter>);
  expect(await screen.findByText('Gold Facial')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /View booking details/ })).toHaveAttribute('href', '/bookings/record-1');
  expect(screen.getByText('#ORA-20261127-0001')).toBeInTheDocument();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ora-20261127-0001' } });
  expect(screen.getByText('Gold Facial')).toBeInTheDocument();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'record-1' } });
  expect(screen.getByText('Gold Facial')).toBeInTheDocument();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'missing' } });
  expect(screen.getByText('Nothing matches this view')).toBeInTheDocument();
});
test('details show authoritative pending status, address, items and cash payment due', async () => {
  API.get.mockResolvedValue({ data: { booking: { ...record, bookingReference: 'ORA-20261127-0001' } } });
  render(<MemoryRouter initialEntries={['/bookings/record-1?placed=1']}><Routes><Route path="/bookings/:id" element={<Activity type="booking" />} /></Routes></MemoryRouter>);
  expect(await screen.findByText('Awaiting confirmation')).toBeInTheDocument();
  expect(screen.getByText('#ORA-20261127-0001')).toBeInTheDocument();
  expect(screen.queryByText('#record-1')).not.toBeInTheDocument();
  expect(screen.getByText('Payment due — not collected yet')).toBeInTheDocument();
  expect(screen.getByText(/Flat 302/)).toBeInTheDocument();
  expect(screen.getByText('Directions: East gate')).toBeInTheDocument();
  expect(screen.getByText(/booking request has been received/)).toBeInTheDocument();
});
test('failed order requests show an error instead of an empty or fabricated history', async () => {
  API.get.mockRejectedValue(new Error('offline'));
  render(<MemoryRouter><Activity type="order" /></MemoryRouter>);
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not load');
  expect(screen.queryByText('Your beauty shelf starts here')).not.toBeInTheDocument();
});

test('customer details follow approval, online balance collection and service completion', async () => {
  const booking = { ...record, prepaymentPlan: true, paymentMethod: 'RAZORPAY', paidOnlinePaise: 12500,
    totalPaise: 50000, balancePaise: 37500, paymentStatus: 'partially_paid', status: 'awaiting_approval', payments: [] };
  API.get.mockImplementation(async () => ({ data: { booking: { ...booking } } }));
  render(<MemoryRouter initialEntries={['/bookings/record-1']}><Routes><Route path="/bookings/:id" element={<Activity type="booking" />} /></Routes></MemoryRouter>);
  expect(await screen.findByText('Under review by our team')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Pay .* online/ })).toBeDisabled();
  booking.status = 'confirmed';
  fireEvent.click(screen.getByRole('button', { name: 'Refresh status' }));
  expect(await screen.findByText(/Your appointment is confirmed/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Pay .* online/ })).toBeEnabled();
  expect(screen.getByRole('button', { name: /in cash on arrival/ })).toBeEnabled();
  Object.assign(booking, { status: 'completed', balancePaise: 0, paidOnlinePaise: 50000, paymentStatus: 'completed', payments: [{ kind: 'balance', amount: 37500 }] });
  fireEvent.click(screen.getByRole('button', { name: 'Refresh status' }));
  expect(await screen.findByText('Latest update: Finished.')).toBeInTheDocument();
  expect(screen.getByText('Payment status').nextSibling).toHaveTextContent('Payment received online');
  expect(screen.queryByRole('button', { name: /Pay .* online/ })).toBeNull();
});
