import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import Reviews from './Reviews';
import { listReviews, updateReview, deleteReview } from '../../services/adminApi';
jest.mock('../../layout/AdminLayout', () => ({ children }) => <main>{children}</main>);
jest.mock('../../services/adminApi', () => ({ listReviews: jest.fn(), updateReview: jest.fn(), deleteReview: jest.fn() }));
const review = { id: 'rev', name: 'Aditya Jha', email: 'client@example.com', phone: '+919876543210', userId: 'customer-1', rating: 4, targetType: 'service', targetId: 'svc', targetName: 'Gold Facial', text: 'A lovely treatment', status: 'pending' };
beforeEach(() => { jest.resetAllMocks(); listReviews.mockResolvedValue([review]); updateReview.mockResolvedValue({}); });
test('admin sees customer and item details and publishes using only a moderation status', async () => {
  render(<Reviews />);
  expect(await screen.findByText('Aditya Jha')).toBeInTheDocument();
  expect(screen.getByText('client@example.com')).toBeInTheDocument();
  expect(screen.getByText('+919876543210')).toBeInTheDocument();
  expect(screen.getByText('Gold Facial')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Approve', exact: true }));
  await waitFor(() => expect(updateReview).toHaveBeenCalledWith({ id: 'rev', status: 'approved' }));
});
test('failed moderation keeps the review visible and shows an error', async () => {
  updateReview.mockRejectedValue(new Error('offline'));
  render(<Reviews />);
  fireEvent.click(await screen.findByRole('button', { name: 'Reject', exact: true }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not update');
  expect(screen.getByText('A lovely treatment')).toBeInTheDocument();
});
