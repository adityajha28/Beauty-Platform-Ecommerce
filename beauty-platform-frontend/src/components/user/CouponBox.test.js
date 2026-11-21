import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import CouponBox from './CouponBox';
import { fetchActiveCoupons, validateCoupon } from '../../services/couponService';

jest.mock('../../services/couponService', () => ({ fetchActiveCoupons: jest.fn(), validateCoupon: jest.fn() }));

beforeEach(() => jest.resetAllMocks());

test('loads current welcome rules and applies the server-calculated discount', async () => {
  fetchActiveCoupons.mockResolvedValue([{ id: 'welcome-service', type: 'service', isActive: true, nextCode: 'ORAYA-SVC-2', discountPercent: 20, used: 1, maxUses: 3, label: '20% off your second booking' }]);
  const result = { valid: true, code: 'ORAYA-SVC-2', subtotal: 1000, discountAmount: 200, message: '20% off applied!' };
  validateCoupon.mockResolvedValue(result);
  const onApply = jest.fn();
  render(<CouponBox type="service" subtotal={1000} onApply={onApply} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Apply ORAYA-SVC-2' }));
  await waitFor(() => expect(onApply).toHaveBeenCalledWith(result));
  expect(validateCoupon).toHaveBeenCalledWith('ORAYA-SVC-2', 'service', 1000);
});

test('returning to checkout refreshes a disabled or exhausted suggestion', async () => {
  fetchActiveCoupons.mockResolvedValueOnce([{ type: 'product', isActive: true, nextCode: 'ORAYA-PROD-1', discountPercent: 10, used: 0, maxUses: 3, label: '10% off' }]).mockResolvedValueOnce([]);
  render(<CouponBox type="product" subtotal={1000} onApply={jest.fn()} />);
  await screen.findByRole('button', { name: 'Apply ORAYA-PROD-1' });
  await act(async () => window.dispatchEvent(new Event('focus')));
  expect(screen.queryByRole('button', { name: 'Apply ORAYA-PROD-1' })).not.toBeInTheDocument();
});

test('changing the subtotal clears a previously applied discount', async () => {
  fetchActiveCoupons.mockResolvedValue([]);
  const onApply = jest.fn();
  const applied = { code: 'ORAYA-SVC-1', subtotal: 1000, discountAmount: 150 };
  const { rerender } = render(<CouponBox type="service" subtotal={1000} applied={applied} onApply={onApply} />);
  await act(async () => {});
  expect(onApply).not.toHaveBeenCalled();
  rerender(<CouponBox type="service" subtotal={2000} applied={applied} onApply={onApply} />);
  expect(onApply).toHaveBeenCalledWith(null);
});

test('promotional coupons appear for the matching cart and remain applied', async () => {
  fetchActiveCoupons.mockResolvedValue([
    { id: 'p1', kind: 'promotion', type: 'product', isActive: true, nextCode: 'SHOP20', label: 'Festive shop offer', discountPercent: 20 },
    { id: 's1', kind: 'promotion', type: 'service', isActive: true, nextCode: 'SALON20', label: 'Salon offer', discountPercent: 20 },
  ]);
  validateCoupon.mockResolvedValue({ valid: true, code: 'SHOP20', subtotal: 1000, discountAmount: 200, message: '20% off applied!' });
  function Checkout() {
    const [coupon, setCoupon] = useState(null);
    return <CouponBox type="product" subtotal={1000} applied={coupon} onApply={setCoupon} />;
  }
  render(<Checkout />);
  fireEvent.click(await screen.findByRole('button', { name: 'Apply SHOP20' }));
  expect(screen.queryByRole('button', { name: 'Apply SALON20' })).not.toBeInTheDocument();
  expect(await screen.findByRole('button', { name: 'Remove' })).toBeInTheDocument();
  expect(screen.getByText(/SHOP20.*200/)).toBeInTheDocument();
});

test('a validation response for an earlier cart total cannot apply to a changed cart', async () => {
  fetchActiveCoupons.mockResolvedValue([]);
  let resolve;
  validateCoupon.mockImplementation(() => new Promise((done) => { resolve = done; }));
  const onApply = jest.fn();
  const { rerender } = render(<CouponBox type="product" subtotal={1000} onApply={onApply} />);
  fireEvent.change(screen.getByPlaceholderText('Enter coupon'), { target: { value: 'SHOP20' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
  rerender(<CouponBox type="product" subtotal={2000} onApply={onApply} />);
  await act(async () => resolve({ valid: true, code: 'SHOP20', subtotal: 1000, discountAmount: 200 }));
  expect(onApply).not.toHaveBeenCalled();
});
