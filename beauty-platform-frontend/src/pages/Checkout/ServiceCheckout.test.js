import { fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { CartProvider, useCart } from '../../context/CartContext';
import { useUser } from '../../context/UserContext';
import { createServiceBooking, getAvailableSlots, getBookingCharge } from '../../services/bookingService';
import { payBooking } from '../../services/bookingPayment';
import CheckoutRouter from './CheckoutRouter';

jest.mock('../../context/UserContext', () => ({ useUser: jest.fn() }));
jest.mock('../../hooks/useOperationsStatus', () => () => ({}));
jest.mock('../../components/Navbar/Navbar', () => () => null);
jest.mock('../../components/BottomNav/BottomNav', () => () => null);
jest.mock('../../components/user/AddressPicker', () => () => null);
jest.mock('../../components/user/CouponBox', () => () => null);
jest.mock('../../services/bookingService', () => ({ createServiceBooking: jest.fn(), getAvailableSlots: jest.fn(), getBookingCharge: jest.fn() }));
jest.mock('../../services/bookingPayment', () => ({ ...jest.requireActual('../../services/bookingPayment'), payBooking: jest.fn() }));

function Start() {
  const { addToCart } = useCart();
  return <Link to="/checkout?type=service" onClick={() => addToCart({ id: 'facial', name: 'Facial', price: 1000 }, 'service')}>Book facial</Link>;
}
function Details() {
  const { pathname, search } = useLocation();
  const { serviceCount } = useCart();
  return <p>{pathname}{search} · {serviceCount} services in cart</p>;
}

function mountAt(path) {
  return render(<MemoryRouter initialEntries={[path]}><CartProvider><Routes>
    <Route path="/" element={<Start />} />
    <Route path="/checkout" element={<CheckoutRouter />} />
    <Route path="/bookings/:id" element={<Details />} />
    <Route path="/cart" element={<p>Empty cart</p>} />
  </Routes></CartProvider></MemoryRouter>);
}

test.each([
  [0, '₹250.00'],
  [4925, '₹262.32'],
])('books with a charge of %i paise and opens the saved booking after clearing the cart', async (fee, advance) => {
  jest.clearAllMocks();
  sessionStorage.clear();
  getBookingCharge.mockResolvedValue(fee);
  const originalCrypto = Object.getOwnPropertyDescriptor(window, 'crypto');
  Object.defineProperty(window, 'crypto', { configurable: true, value: { randomUUID: () => 'client-reference' } });
  const address = { id: 'home' };
  useUser.mockReturnValue({ defaultAddress: address, addresses: [address], refreshBookings: jest.fn() });
  getAvailableSlots.mockResolvedValue(['10:30 AM']);
  createServiceBooking.mockResolvedValue({ id: 'saved-42', status: 'awaiting_payment' });
  payBooking.mockResolvedValue({ id: 'saved-42', status: 'awaiting_approval' });
  try {
    const initial = mountAt('/');
    fireEvent.click(screen.getByText('Book facial'));
    const payLabel = `Pay ${advance} & book`;
    await screen.findByRole('button', { name: payLabel });
    initial.unmount();
    const reloaded = mountAt('/checkout?type=service');
    const pay = await screen.findByRole('button', { name: payLabel });
    expect(screen.getByText(/at least 5 hours before your appointment/)).toHaveTextContent('deduct ₹100 once');
    if (fee) {
      expect(screen.getByText('Convenience charge').parentElement).toHaveTextContent('₹49.25');
      expect(screen.getByText(/professional’s travel/)).toBeVisible();
      expect(screen.getByText('On arrival').parentElement).toHaveTextContent('₹786.93');
    } else {
      expect(screen.queryByText('Convenience charge')).toBeNull();
    }
    fireEvent.click(pay);
    expect(screen.getByRole('dialog', { name: 'Choose an appointment time' })).toBeInTheDocument();
    expect(createServiceBooking).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: '10:30 AM' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: payLabel }));
    expect(await screen.findByText('/bookings/saved-42?placed=1 · 0 services in cart')).toBeInTheDocument();
    expect(createServiceBooking).toHaveBeenCalledWith(expect.objectContaining({
      expectedChargePaise: fee, expectedTotalPaise: 100000 + fee,
    }));
    reloaded.unmount();
    mountAt('/checkout?type=service');
    expect(await screen.findByText('Empty cart')).toBeVisible();
  } finally {
    if (originalCrypto) Object.defineProperty(window, 'crypto', originalCrypto);
    else delete window.crypto;
  }
});
