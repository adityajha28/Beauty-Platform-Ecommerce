import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Operations from './Operations';
import API from '../../../services/api';
import { DEFAULT_OPERATIONS, KEYS } from '../../../services/cmsStorage';

jest.mock('../../../services/api', () => ({ get: jest.fn(), put: jest.fn() }));
jest.mock('../../layout/AdminLayout', () => ({ children }) => <main>{children}</main>);
jest.mock('./BookingCharge', () => () => null);

beforeEach(() => {
  localStorage.removeItem(KEYS.operations);
  API.get.mockResolvedValue({ data: { operations: DEFAULT_OPERATIONS } });
  API.put.mockImplementation(async (_, operations) => ({ data: { operations: { ...operations, revision: operations.revision + 1 } } }));
});

test('store release is independent of order pause and Resume everything', async () => {
  render(<Operations />);
  const toggle = await screen.findByRole('switch', { name: 'Enable product store' });
  const orders = screen.getByLabelText('Product orders');
  expect(toggle).not.toBeChecked();
  expect(orders).toBeDisabled();
  fireEvent.click(screen.getByText('Resume everything'));
  await screen.findByText(/Saved at/);
  expect(API.put).toHaveBeenCalledWith('/admin/operations', expect.objectContaining({ productStoreEnabled: false, productsOpen: true }));
  fireEvent.click(toggle);
  await waitFor(() => expect(toggle).toBeChecked());
  expect(orders).toBeChecked();
  fireEvent.click(orders);
  await waitFor(() => expect(orders).not.toBeChecked());
  expect(toggle).toBeChecked();
  expect(API.put).toHaveBeenLastCalledWith('/admin/operations', expect.objectContaining({ revision: 2, productStoreEnabled: true, productsOpen: false }));
  fireEvent.click(toggle);
  await waitFor(() => expect(toggle).not.toBeChecked());
  expect(screen.getByLabelText('Service bookings')).toBeChecked();
});

test('failed save does not publish a browser-only store', async () => {
  API.put.mockRejectedValueOnce(new Error('offline'));
  render(<Operations />);
  const toggle = await screen.findByRole('switch');
  fireEvent.click(toggle);
  expect(await screen.findByRole('alert')).toHaveTextContent('Save not confirmed');
  expect(toggle).not.toBeChecked();
  expect(screen.queryByText(/Saved at/)).toBeNull();
  expect(localStorage.getItem(KEYS.operations)).toBeNull();
});
