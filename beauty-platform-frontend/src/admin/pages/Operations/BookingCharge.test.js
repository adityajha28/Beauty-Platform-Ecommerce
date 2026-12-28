import { fireEvent, render, screen } from '@testing-library/react';
import BookingCharge from './BookingCharge';
import { getBookingCharge, saveBookingCharge } from '../../services/adminApi';

jest.mock('../../services/adminApi', () => ({ getBookingCharge: jest.fn(), saveBookingCharge: jest.fn() }));

test('the admin can set the travel charge, retry a failed save and remove it', async () => {
  getBookingCharge.mockResolvedValue(0);
  saveBookingCharge.mockRejectedValueOnce(new Error('offline')).mockImplementation(async amount => amount);
  render(<BookingCharge />);
  const field = await screen.findByLabelText(/Amount per booking/);
  const save = screen.getByRole('button', { name: 'Save charge' });
  expect(field).toHaveValue(0);
  expect(save).toBeDisabled();
  fireEvent.change(field, { target: { value: '49.25' } });
  fireEvent.click(save);
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not save');
  expect(field).toHaveValue(49.25);
  fireEvent.click(save);
  expect(await screen.findByText('₹49.25 per booking')).toBeVisible();
  expect(saveBookingCharge).toHaveBeenLastCalledWith(4925);
  fireEvent.change(field, { target: { value: '0' } });
  fireEvent.click(save);
  expect(await screen.findByText('Off')).toBeVisible();
  expect(saveBookingCharge).toHaveBeenLastCalledWith(0);
});
