import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ReviewsProvider, ClientReviews, ReviewButton } from './ReviewExperience';
import ServiceDetails from '../catalog/ServiceDetails';
import ProductDetails from '../catalog/ProductDetails';
import API from '../../services/api';
import useSession from '../../auth/hooks/useSession';
import useOperationsStatus from '../../hooks/useOperationsStatus';
jest.mock('../../hooks/useOperationsStatus', () => jest.fn());
jest.mock('../../services/api', () => ({ get: jest.fn(), post: jest.fn() }));
jest.mock('../../auth/hooks/useSession', () => jest.fn());
const service = { id: 'svc', name: 'Gold Facial', price: 999, duration: '60 mins', description: 'A gentle facial.', included: 'Cleanse and massage', preparation: 'Please remove makeup.' };
const published = { id: 'review-1', name: 'Client One', rating: 4, text: 'A lovely facial', targetType: 'service', targetId: 'svc', targetName: 'Gold Facial', status: 'approved', isActive: true };
const view = (children) => <MemoryRouter><ReviewsProvider>{children}</ReviewsProvider></MemoryRouter>;
beforeEach(() => {
  useOperationsStatus.mockReturnValue({ productStoreEnabled: true });
  jest.clearAllMocks(); useSession.mockReturnValue({ token: 'customer-token' });
  API.get.mockImplementation(async (url) => ({ data: { items: url === '/cms/reviews' ? [published, { ...published, id: 'pending', text: 'PRIVATE PENDING', status: 'pending' }] : [service] } }));
  API.post.mockResolvedValue({ data: { review: { id: 'pending-new', status: 'pending' } } });
});

test('hidden store excludes product feedback and keeps service reviews', async () => {
  useOperationsStatus.mockReturnValue({ productStoreEnabled: false });
  API.get.mockResolvedValue({ data: { items: [published, { ...published, id: 'p', targetType: 'product', text: 'Serum review' }] } });
  render(view(<ClientReviews />));
  expect(await screen.findByText('A lovely facial')).toBeVisible();
  expect(screen.queryByText('Serum review')).toBeNull();
  expect(screen.queryByText('Review a product')).toBeNull();
  expect(screen.getByText('Review a service')).toBeVisible();
});

test('only approved reviews appear in the combined feed', async () => {
  render(view(<ClientReviews />));
  expect(await screen.findByText('A lovely facial')).toBeInTheDocument();
  expect(screen.queryByText('PRIVATE PENDING')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Products', exact: true }));
  expect(screen.queryByText('A lovely facial')).not.toBeInTheDocument();
});
test('guest review buttons open a sign-in prompt, without submitting', async () => {
  useSession.mockReturnValue({ token: null });
  await act(async () => { render(view(<ReviewButton type="service" item={service} />)); });
  fireEvent.click(screen.getByRole('button', { name: 'Write a review' }));
  expect(screen.getByRole('link', { name: 'Sign in to review' })).toHaveAttribute('href', expect.stringContaining('/auth?mode=login'));
  expect(screen.queryByRole('button', { name: 'Submit' })).not.toBeInTheDocument();
  expect(API.post).not.toHaveBeenCalled();
});
test('rating and feedback are submitted to the server and remain pending', async () => {
  render(view(<><ReviewButton type="service" item={service} /><ClientReviews /></>));
  fireEvent.click(screen.getByRole('button', { name: 'Write a review' }));
  fireEvent.click(screen.getByRole('radio', { name: '5 stars' }));
  fireEvent.change(screen.getByLabelText('Your feedback'), { target: { value: 'NEW PRIVATE FEEDBACK' } });
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
  expect(await screen.findByText('Thank you for sharing')).toBeInTheDocument();
  expect(API.post).toHaveBeenCalledWith('/reviews', { targetType: 'service', targetId: 'svc', rating: 5, text: 'NEW PRIVATE FEEDBACK' }, expect.objectContaining({ authRole: 'customer' }));
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(screen.queryByText('NEW PRIVATE FEEDBACK')).not.toBeInTheDocument();
});
test('submission failure preserves feedback and supports retry', async () => {
  API.post.mockRejectedValueOnce(new Error('offline'));
  render(view(<ReviewButton type="product" item={{ id: 'prd', name: 'Serum' }} />));
  fireEvent.click(screen.getByRole('button', { name: 'Write a review' }));
  fireEvent.click(screen.getByRole('radio', { name: '3 stars' }));
  fireEvent.change(screen.getByLabelText('Your feedback'), { target: { value: 'Keep this draft' } });
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not submit');
  expect(screen.getByLabelText('Your feedback')).toHaveValue('Keep this draft');
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
  expect(await screen.findByText('Thank you for sharing')).toBeInTheDocument();
});
test('service details show catalog information, add to cart and support nested review dialogs', async () => {
  const onAdd = jest.fn(); const onClose = jest.fn();
  await act(async () => { render(view(<ServiceDetails service={service} onClose={onClose} onAdd={onAdd} />)); });
  expect(screen.getByText('Cleanse and massage')).toBeInTheDocument();
  expect(screen.getByText('Please remove makeup.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Add to cart' }));
  expect(onAdd).toHaveBeenCalledWith(service);
  fireEvent.click(screen.getAllByRole('button', { name: 'Write a review' })[0]);
  expect(screen.getAllByRole('dialog')).toHaveLength(2);
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  expect(onClose).not.toHaveBeenCalled();
});
test('unavailable product details retain review access and replace ordering with Notify me', async () => {
  await act(async () => { render(view(<ProductDetails product={{ id: 'prd', name: 'Serum', price: 100, stock: 0, howToUse: 'Apply a small amount.' }} onClose={() => {}} onAdd={jest.fn()} />)); });
  expect(screen.getByText('Apply a small amount.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Notify me' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Add to cart' })).not.toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: 'Write a review' }).length).toBeGreaterThan(0);
});

test('refreshing an access token for the same customer preserves the draft', async () => {
  const token = (suffix) => `x.${btoa(JSON.stringify({ userId: 'same-customer' }))}.${suffix}`;
  useSession.mockReturnValue({ token: token('first') });
  const content = view(<ReviewButton type="service" item={service} />);
  const { rerender } = render(content);
  fireEvent.click(screen.getByRole('button', { name: 'Write a review' }));
  fireEvent.click(screen.getByRole('radio', { name: '4 stars' }));
  fireEvent.change(screen.getByLabelText('Your feedback'), { target: { value: 'Keep my draft across refresh' } });
  useSession.mockReturnValue({ token: token('refreshed') });
  rerender(view(<ReviewButton type="service" item={service} />));
  expect(screen.getByLabelText('Your feedback')).toHaveValue('Keep my draft across refresh');
  expect(screen.getByRole('radio', { name: '4 stars' })).toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
  expect(await screen.findByText('Thank you for sharing')).toBeInTheDocument();
});
