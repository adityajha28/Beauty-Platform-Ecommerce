import { StrictMode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { CartProvider, useCart } from './CartContext';
import { tokenStorage } from '../utils/authStorage';

jest.mock('../hooks/useOperationsStatus', () => () => ({ servicesOpen: true, productStoreEnabled: true }));

const facial = { id: 'facial', name: 'Facial', price: 500, originalPrice: 700, image: '/facial.jpg' };
const bundle = {
  id: 'special-pkg:a,b,c,d', name: 'Premium 4', price: 1200,
  packageServiceIds: ['a', 'b', 'c', 'd'],
  selectedServices: ['a', 'b', 'c', 'd'].map(id => ({ id, name: 'Service ' + id })),
};
function mountCart() {
  return renderHook(useCart, {
    wrapper: ({ children }) => <StrictMode><CartProvider>{children}</CartProvider></StrictMode>,
  });
}
function signIn(userId, version = 1) {
  const token = 'header.' + btoa(JSON.stringify({ role: 'customer', userId, version })) + '.signature';
  tokenStorage.set(token, null, 'customer');
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

test('reload restores service quantities, savings and selected package services before the first render', () => {
  const first = mountCart();
  act(() => {
    first.result.current.addToCart(facial, 'service');
    first.result.current.increaseQty(facial.id, 'service');
    first.result.current.addToCart(bundle, 'service');
  });
  expect(first.result.current.serviceCount).toBe(3);
  first.unmount();
  const next = mountCart();
  expect(next.result.current.serviceItems).toEqual([{ ...facial, quantity: 2 }, { ...bundle, quantity: 1 }]);
  expect(next.result.current.serviceSubtotal).toBe(2200);
  expect(next.result.current.cartOpen).toBe(false);
  act(() => {
    next.result.current.decreaseQty(facial.id, 'service');
    next.result.current.removeFromCart(bundle.id, 'service');
    next.result.current.clearCart('product');
  });
  next.unmount();
  const last = mountCart();
  expect(last.result.current.serviceItems).toEqual([{ ...facial, quantity: 1 }]);
  act(() => last.result.current.clearCart('all'));
  last.unmount();
  expect(mountCart().result.current.serviceCount).toBe(0);
});

test('guest services follow sign-in and token refresh but never another customer or logout', () => {
  const guest = mountCart();
  act(() => guest.result.current.addToCart(facial, 'service'));
  act(() => signIn('first'));
  act(() => signIn('first', 2));
  guest.unmount();
  const customer = mountCart();
  expect(customer.result.current.serviceCount).toBe(1);
  act(() => signIn('second'));
  expect(customer.result.current.serviceItems).toEqual([]);
  act(() => customer.result.current.addToCart(bundle, 'service'));
  act(() => tokenStorage.clear('customer'));
  expect(customer.result.current.serviceCount).toBe(0);
  customer.unmount();
  expect(mountCart().result.current.serviceCount).toBe(0);
});

test('a different customer signing in while the cart is unmounted cannot restore the prior cart', () => {
  signIn('first');
  const first = mountCart();
  act(() => first.result.current.addToCart(facial, 'service'));
  first.unmount();
  signIn('second');
  expect(mountCart().result.current.serviceCount).toBe(0);
});

test('corrupted service data does not break the cart or discard valid lines', () => {
  sessionStorage.setItem('oraya_service_cart_v1', '{invalid');
  const empty = mountCart();
  expect(empty.result.current.serviceCount).toBe(0);
  empty.unmount();
  sessionStorage.setItem('oraya_service_cart_v1', JSON.stringify({
    owner: null, items: [null, { ...facial, quantity: -1 }, { ...bundle, quantity: 1, selectedServices: {} },
      { ...facial, quantity: 1 }],
  }));
  expect(mountCart().result.current.serviceSubtotal).toBe(500);
});

test('the cart still works in memory if the browser blocks session storage', () => {
  const storage = jest.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => { throw new Error('Blocked'); });
  try {
    const { result } = mountCart();
    act(() => result.current.addToCart(facial, 'service'));
    expect(result.current.serviceCount).toBe(1);
    act(() => result.current.clearCart('service'));
    expect(result.current.serviceCount).toBe(0);
  } finally {
    storage.mockRestore();
  }
});
