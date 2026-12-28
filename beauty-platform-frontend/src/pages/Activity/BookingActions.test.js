import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import BookingActions from './BookingActions';
import { bookingAction, payBooking } from '../../services/bookingPayment';
import { getAvailableSlots } from '../../services/bookingService';

jest.mock('../../services/bookingPayment', () => ({ ...jest.requireActual('../../services/bookingPayment'), bookingAction: jest.fn(), payBooking: jest.fn() }));
jest.mock('../../services/bookingService', () => ({ getAvailableSlots: jest.fn() }));
const b = { id: 'appointment', prepaymentPlan: true, status: 'confirmed', paidOnlinePaise: 25000, balancePaise: 75000, actions: {
  canCancel: true, canReschedule: true, cancellationFeePaise: 10000, refundPaise: 15000, cashRefundPaise: 0,
  cancellationReasons: { plans: 'Change of plans', other: 'Other' }, minDate: '2030-04-20', maxDate: '2030-04-27',
} };

test('customer sees the refund quote and explicitly confirms it', async () => {
  const refresh = jest.fn();
  render(<BookingActions booking={b} refresh={refresh} />);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel booking' }));
  expect(screen.getByText('Total refund').nextSibling).toHaveTextContent('₹150.00');
  expect(screen.getByText('Cancellation fee').nextSibling).toHaveTextContent('₹100.00');
  expect(screen.getByRole('button', { name: 'Confirm cancellation' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Reason for cancellation'), { target: { value: 'plans' } });
  expect(bookingAction).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Confirm cancellation' }));
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(bookingAction).toHaveBeenCalledWith(b.id, 'cancel', {
    reasonCode: 'plans', expectedRefundPaise: 15000, expectedCashRefundPaise: 0, expectedFeePaise: 10000,
  });
});

test('Other requires a reason and sends trimmed text with the full refund quote', async () => {
  const fullRefund = { ...b, actions: { ...b.actions, cancellationFeePaise: 0, refundPaise: 25000 } };
  render(<BookingActions booking={fullRefund} refresh={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel booking' }));
  expect(screen.getByText('Total refund').nextSibling).toHaveTextContent('₹250.00');
  fireEvent.change(screen.getByLabelText('Reason for cancellation'), { target: { value: 'other' } });
  const text = screen.getByRole('textbox', { name: 'Tell us why' });
  expect(text).toHaveAttribute('maxlength', '300');
  fireEvent.change(text, { target: { value: '  ' } });
  const submit = screen.getByRole('button', { name: 'Confirm cancellation' });
  expect(submit).toBeDisabled();
  fireEvent.change(text, { target: { value: '  Delayed train  ' } });
  fireEvent.click(submit);
  await screen.findByText('Booking cancelled.');
  expect(bookingAction).toHaveBeenCalledWith(b.id, 'cancel', {
    reasonCode: 'other', reason: 'Delayed train', expectedRefundPaise: 25000, expectedCashRefundPaise: 0, expectedFeePaise: 0,
  });
});

test('a changed quote requires a fresh confirmation and keeping a booking sends nothing', () => {
  const { rerender } = render(<BookingActions booking={{ ...b, actions: { ...b.actions, cancellationFeePaise: 0, refundPaise: 25000 } }} refresh={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel booking' }));
  fireEvent.change(screen.getByLabelText('Reason for cancellation'), { target: { value: 'plans' } });
  rerender(<BookingActions booking={b} refresh={jest.fn()} />);
  expect(screen.getByRole('button', { name: 'Confirm cancellation' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Keep booking' }));
  expect(bookingAction).not.toHaveBeenCalled();
});

test('past percentage refunds remain readable on cancelled booking receipts', () => {
  render(<BookingActions booking={{ ...b, status: 'cancelled', actions: {}, cancellation: { refundPaise: 7500, refundPercent: 30 } }} refresh={jest.fn()} />);
  expect(screen.getByText(/₹75.00 .*30% of prepayment/)).toBeVisible();
  expect(screen.queryByText(/Cancellation fee/)).toBeNull();
});

test('reschedule form uses available times and the seven-day window', async () => {
  getAvailableSlots.mockResolvedValue(['10:30 AM']);
  render(<BookingActions booking={b} refresh={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Reschedule appointment' }));
  expect(screen.getByLabelText('Date')).toHaveAttribute('max', b.actions.maxDate);
  await screen.findByRole('option', { name: '10:30 AM' });
  fireEvent.change(screen.getByRole('combobox'), { target: { value: '10:30 AM' } });
  fireEvent.click(screen.getByRole('button', { name: 'Confirm new slot' }));
  await screen.findByText('Appointment rescheduled.');
  expect(bookingAction).toHaveBeenCalledWith(b.id, 'reschedule', { date: b.actions.minDate, slot: '10:30 AM' });
});

test('approval enables online payment, including after arrival', async () => {
  const { rerender } = render(<BookingActions booking={{ ...b, status: 'awaiting_approval' }} refresh={jest.fn()} />);
  expect(screen.getByRole('button', { name: /Pay .* online/ })).toBeDisabled();
  expect(screen.getByRole('button', { name: /in cash on arrival/ })).toBeEnabled();
  rerender(<BookingActions booking={b} refresh={jest.fn()} />);
  expect(screen.getByRole('button', { name: 'Pay ₹750.00 online' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /in cash on arrival/ })).toBeInTheDocument();
  const arrived = { ...b, status: 'arrived', rescheduleCount: 1, actions: { ...b.actions, canReschedule: false } };
  rerender(<BookingActions booking={arrived} refresh={jest.fn()} />);
  expect(screen.queryByText('Reschedule appointment')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Pay balance online' }));
  await screen.findByText('Payment status updated.');
  expect(payBooking).toHaveBeenCalledWith(arrived);
});

test('choosing cash saves the preference and leaves the balance due until collection', async () => {
  const refresh = jest.fn();
  const { rerender } = render(<BookingActions booking={b} refresh={refresh} />);
  fireEvent.click(screen.getByRole('button', { name: 'Pay ₹750.00 in cash on arrival' }));
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(bookingAction).toHaveBeenCalledWith(b.id, 'choose-cash');
  expect(payBooking).not.toHaveBeenCalled();
  rerender(<BookingActions booking={{ ...b, balancePaymentPreference: 'cash' }} refresh={refresh} />);
  expect(screen.getByText('Balance due').nextSibling).toHaveTextContent('₹750.00');
  expect(screen.getByText(/Please pay ₹750.00 in cash to your professional/)).toBeInTheDocument();
  rerender(<BookingActions booking={{ ...b, status: 'in_progress', paidCashPaise: 75000, balancePaise: 0 }} refresh={refresh} />);
  expect(screen.queryByRole('button', { name: /cash on arrival/ })).toBeNull();
});

