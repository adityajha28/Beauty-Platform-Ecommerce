import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import BookingActions from './BookingActions';
import API from '../../services/api';

jest.mock('../../auth/hooks/useSession', () => () => ({ token: 'customer-session' }));
jest.mock('../../services/api', () => ({ post: jest.fn(), get: jest.fn() }));
const booking = {
  id: 'visit', userId: 'client', prepaymentPlan: true, status: 'confirmed', balancePaise: 10000,
  items: [{ id: 'special-pkg:1', selectedServices: [{ id: 'facial', name: 'Facial' }, { id: 'mani', name: 'Manicure' }] }]
};
const view = changes => <MemoryRouter><BookingActions booking={{ ...booking, ...changes }} refresh={jest.fn()} /></MemoryRouter>;
beforeEach(() => { localStorage.clear(); jest.clearAllMocks(); });

test('arrival, start, and completion follow the booking and respect dismissal after refresh', () => {
  const { rerender, unmount } = render(view({}));
  expect(screen.queryByRole('dialog')).toBeNull();
  rerender(view({ status: 'arrived' }));
  let dialog = screen.getByRole('dialog');
  expect(within(dialog).getByText('₹100.00')).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Back to appointment' }));
  rerender(view({ status: 'arrived', balancePaise: 0 }));
  expect(screen.queryByRole('dialog')).toBeNull();
  rerender(view({ status: 'in_progress', balancePaise: 0 }));
  expect(screen.getByRole('dialog')).toHaveTextContent('Set your phone aside if you like');
  rerender(view({ status: 'completed', balancePaise: 0 }));
  dialog = screen.getByRole('dialog', { name: 'How was your treatment?' });
  expect(within(dialog).getByRole('link', { name: 'Explore other services' })).toHaveAttribute('href', '/services');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Skip for now' }));
  unmount();
  render(view({ status: 'completed', balancePaise: 0 }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(API.post).not.toHaveBeenCalled();
});

test('a fully paid arrival prompt requests no payment', () => {
  render(view({ status: 'arrived', balancePaise: 0 }));
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).queryByText(/pay|balance/i)).toBeNull();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('completed package opens a working review form for the selected treatment', async () => {
  API.post.mockResolvedValue({ data: {} });
  const { rerender } = render(view({ status: 'completed', balancePaise: 0 }));
  fireEvent.change(screen.getByLabelText('Service'), { target: { value: 'mani' } });
  fireEvent.click(screen.getByRole('radio', { name: '5 stars' }));
  fireEvent.change(screen.getByLabelText('Your feedback'), { target: { value: 'A lovely manicure.' } });
  rerender(view({ status: 'completed', balancePaise: 0 }));
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
  expect(await screen.findByText('Thank you for sharing')).toBeInTheDocument();
  expect(API.post).toHaveBeenCalledWith('/reviews', { targetType: 'service', targetId: 'mani', text: 'A lovely manicure.', rating: 5 }, { authRole: 'customer' });
});
