import { fireEvent, render, screen } from '@testing-library/react';
import NotifyButton from './NotifyButton';
import useSession from '../../auth/hooks/useSession';
import API from '../../services/api';
import { isUnavailable } from '../../utils/availability';
import ServiceCard from '../cards/ServiceCard';
jest.mock('../../auth/hooks/useSession', () => jest.fn());
jest.mock('../../services/api', () => ({ post: jest.fn() }));
jest.mock('../forms/BookingForm', () => () => null);
beforeEach(() => { jest.clearAllMocks(); useSession.mockReturnValue({ token: 'customer-token' }); });

test('stock and availability block purchases independently of visibility', () => {
  expect(isUnavailable({ stock: 0 }, 'product')).toBe(true);
  expect(isUnavailable({ stock: 3, isAvailable: false }, 'product')).toBe(true);
  expect(isUnavailable({ stock: 3 }, 'product')).toBe(false);
  expect(isUnavailable({ isAvailable: false })).toBe(true);
});
test('unavailable service stays visible and offers notifications instead of booking', () => {
  render(<ServiceCard service={{ id: 'svc', name: 'Gold Facial', isAvailable: false }} />);
  expect(screen.getByText('Gold Facial')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Notify me' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Book Service' })).not.toBeInTheDocument();
});
test('notify saves a customer subscription and prevents duplicate clicks', async () => {
  API.post.mockResolvedValue({ data: {} });
  render(<NotifyButton item={{ id: 'prd' }} type="product" />);
  fireEvent.click(screen.getByRole('button', { name: 'Notify me' }));
  expect(await screen.findByRole('button', { name: 'Notification requested' })).toBeDisabled();
  expect(API.post).toHaveBeenCalledWith('/availability/subscribe', { type: 'product', itemId: 'prd' }, expect.objectContaining({ authRole: 'customer' }));
});
test('guests receive a sign-in explanation and failed requests can be retried', async () => {
  useSession.mockReturnValue({ token: null });
  const { rerender } = render(<NotifyButton item={{ id: 'prd' }} type="product" />);
  fireEvent.click(screen.getByRole('button', { name: 'Notify me' }));
  expect(screen.getByRole('status')).toHaveTextContent('Please sign in');
  expect(API.post).not.toHaveBeenCalled();
  useSession.mockReturnValue({ token: 'customer-token' });
  rerender(<NotifyButton item={{ id: 'prd' }} type="product" />);
  API.post.mockRejectedValue(new Error('offline'));
  fireEvent.click(screen.getByRole('button', { name: 'Notify me' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Could not save');
  expect(screen.getByRole('button', { name: 'Notify me' })).toBeEnabled();
});
