import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import Reviews from './Reviews';
import { MemoryRouter } from 'react-router-dom';
import { listReviews, updateReview, deleteReview } from '../../services/adminApi';
jest.mock('../../layout/AdminLayout', () => ({ children }) => <main>{children}</main>);
jest.mock('../../services/adminApi', () => ({ listReviews: jest.fn(), updateReview: jest.fn(), deleteReview: jest.fn() }));
const review = { id: 'rev', name: 'Aditya Jha', email: 'client@example.com', phone: '+919876543210', userId: 'customer-1', rating: 4, targetType: 'service', targetId: 'svc', targetName: 'Gold Facial', text: 'A lovely treatment', status: 'pending' };
beforeEach(() => { jest.resetAllMocks(); listReviews.mockResolvedValue([review]); updateReview.mockResolvedValue({}); });
test('admin sees customer and item details and publishes using only a moderation status', async () => {
  render(<MemoryRouter><Reviews /></MemoryRouter>);
  expect(await screen.findByText('Aditya Jha')).toBeInTheDocument();
  expect(screen.getByText('client@example.com')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'View profile' })).toHaveAttribute('href', '/admin/users/customer-1');
  expect(screen.getByText('+919876543210')).toBeInTheDocument();
  expect(screen.getByText('Gold Facial')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Approve', exact: true }));
  await waitFor(() => expect(updateReview).toHaveBeenCalledWith({ id: 'rev', status: 'approved' }));
});
test('a review alert isolates the matching feedback and lets the admin return to all reviews', async () => {
  listReviews.mockResolvedValue([review, { ...review, id: 'other', text: 'Second review' }]);
  render(<MemoryRouter initialEntries={['/admin/reviews?review=rev']}><Reviews /></MemoryRouter>);
  expect(await screen.findByText(review.text)).toBeVisible();
  expect(screen.queryByText('Second review')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Back to reviews' }));
  expect(screen.getByText('Second review')).toBeVisible();
});
test('failed moderation keeps the review visible and shows an error', async () => {
  updateReview.mockRejectedValue(new Error('offline'));
  render(<MemoryRouter><Reviews /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Reject', exact: true }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not update');
  expect(screen.getByText('A lovely treatment')).toBeInTheDocument();
});
