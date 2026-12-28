import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import StoreRoutes from './StoreRoutes';
import { OperationsProvider } from '../../hooks/useOperationsStatus';
import { CartProvider, useCart } from '../../context/CartContext';
import { getOperations } from '../../services/cmsService';
import { KEYS, setOperationsStatus } from '../../services/cmsStorage';
import CartPanel from '../../components/Cart/CartPanel';
import Home from '../Home/Home';
import { getProducts, getProductCategories } from '../../services/cmsService';

jest.mock('../../components/Navbar/Navbar', () => () => null);
jest.mock('../../components/BottomNav/BottomNav', () => () => null);
jest.mock('../../services/cmsService', () => ({
  getOperations: jest.fn(), getProducts: jest.fn(async () => []), getProductCategories: jest.fn(async () => []),
  getOffers: async () => [], getMakeupBanners: async () => [],
}));
jest.mock('../../services/servicesCatalogService', () => ({ fetchCategories: async () => [], fetchPopularServices: async () => [] }));
jest.mock('../../components/Hero/Hero', () => () => null);
jest.mock('../../sections/ExploreServicesSection/ExploreServicesSection', () => () => <h2>Service catalogue</h2>);
jest.mock('../../sections/MostBookedSection/MostBookedSection', () => () => null);
jest.mock('../../sections/AdBannerSection/AdBannerSection', () => () => null);
jest.mock('../../sections/OffersStripeSection/OffersStripeSection', () => () => null);
jest.mock('../../sections/ProductsSection/ProductsSection', () => () => <h2>Product catalogue</h2>);

function Path() {
  const location = useLocation();
  return <p>{location.pathname + location.search}</p>;
}
function mount(url, page = <Path />) {
  return render(<MemoryRouter initialEntries={[url]}><OperationsProvider><CartProvider>
    <StoreRoutes>{page}</StoreRoutes>
  </CartProvider></OperationsProvider></MemoryRouter>);
}
beforeEach(() => {
  getOperations.mockResolvedValue({ productStoreEnabled: false, servicesOpen: true, productsOpen: true });
  getProducts.mockResolvedValue([]);
  getProductCategories.mockResolvedValue([]);
});

test.each(['/products', '/products?search=serum', '/orders', '/orders/abc', '/wishlist', '/checkout?type=product',
  '/profile?tab=orders', '/checkout/success?type=order'])('hidden product URL %s only shows the preview', async url => {
  mount(url);
  expect(await screen.findByRole('heading', { name: /coming soon/i })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Explore our services' })).toHaveAttribute('href', '/services');
  expect(screen.queryByRole('tab', { name: 'Products' })).toBeNull();
});

test.each(['/checkout?type=service', '/bookings/abc', '/admin/products', '/admin/orders'])('unrelated route %s stays available', async url => {
  mount(url);
  expect(await screen.findByText(url)).toBeVisible();
});

test('old product cart links select services', async () => {
  mount('/cart?tab=products');
  expect(await screen.findByText('/cart?tab=services')).toBeVisible();
});

test('a cached open flag cannot open a store when the settings request fails', async () => {
  localStorage.setItem(KEYS.operations, JSON.stringify({ productStoreEnabled: true }));
  getOperations.mockRejectedValueOnce(new Error('offline'));
  mount('/products');
  expect(await screen.findByRole('heading', { name: /coming soon/i })).toBeVisible();
});

test('visible store still allows browsing while paused and switches to the preview on focus', async () => {
  getOperations.mockResolvedValueOnce({ productStoreEnabled: true, productsOpen: false });
  mount('/products');
  expect(await screen.findByText('/products')).toBeVisible();
  fireEvent.focus(window);
  expect(await screen.findByRole('heading', { name: /coming soon/i })).toBeVisible();
});

test('homepage loads products only when enabled', async () => {
  mount('/', <Home />);
  await screen.findByText('Service catalogue');
  expect(getProducts).not.toHaveBeenCalled();
  expect(getProductCategories).not.toHaveBeenCalled();
  expect(screen.queryByText('Product catalogue')).toBeNull();
  await act(async () => setOperationsStatus({ productStoreEnabled: true }));
  expect(getProducts).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Product catalogue')).toBeVisible();
});

test('store changes hide saved products without deleting them or service selections', async () => {
  let cart;
  function Consumer() { cart = useCart(); return <CartPanel />; }
  getOperations.mockResolvedValueOnce({ productStoreEnabled: true, productsOpen: true });
  mount('/', <Consumer />);
  await waitFor(() => expect(cart.operations.productStoreEnabled).toBe(true));
  act(() => {
    cart.addToCart({ id: 'svc', price: 500, name: 'Facial' }, 'service');
    cart.addToCart({ id: 'prd', price: 300, name: 'Serum' }, 'product');
  });
  expect(cart.cartCount).toBe(2);
  act(() => setOperationsStatus({ productStoreEnabled: false }));
  expect(cart.cartCount).toBe(1);
  expect(cart.cartType).toBe('service');
  expect(cart.productSubtotal).toBe(0);
  expect(cart.isOperational('product')).toBe(false);
  expect(screen.queryByText('Serum')).toBeNull();
  expect(screen.getByText('Facial')).toBeVisible();
  act(() => setOperationsStatus({ productStoreEnabled: true, productsOpen: false }));
  expect(cart.productSubtotal).toBe(300);
  expect(cart.isOperational('product')).toBe(false);
  expect(cart.isOperational('service')).toBe(true);
  expect(screen.queryByRole('link', { name: 'Checkout' })).toBeNull();
  expect(screen.getByRole('status')).toHaveTextContent(/paused/);
});
