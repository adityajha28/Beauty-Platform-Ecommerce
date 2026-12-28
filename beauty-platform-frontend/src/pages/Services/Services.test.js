import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Services from './Services';
import { useCart } from '../../context/CartContext';
import { fetchCategories, fetchCustomPackage } from '../../services/servicesCatalogService';

jest.mock('../../context/CartContext', () => ({ useCart: jest.fn() }));
jest.mock('../../services/servicesCatalogService', () => ({
  fetchCategories: jest.fn(), fetchCustomPackage: jest.fn(),
}));
jest.mock('../../hooks/useOperationsStatus', () => () => ({ servicesOpen: true }));
jest.mock('../../components/Navbar/Navbar', () => () => null);
jest.mock('../../components/BottomNav/BottomNav', () => () => null);
jest.mock('../../components/Cart/CartPanel', () => () => null);
jest.mock('../../components/catalog/CatalogIntro', () => () => null);
jest.mock('../../components/catalog/ServiceDetails', () => () => null);
jest.mock('../../components/reviews/ReviewExperience', () => ({ ReviewButton: () => null }));
jest.mock('../../components/availability/NotifyButton', () => () => null);
jest.mock('../../components/OperationsNotice/OperationsNotice', () => () => null);
jest.mock('../../components/FloatingCartFab/FloatingCartFab', () => () => null);

test('builds each tier using only the configured options and its own price', async () => {
  const cart = { serviceItems: [], setCartType: jest.fn(), addToCart: jest.fn() };
  useCart.mockReturnValue(cart);
  fetchCategories.mockResolvedValue([{ id: 'packages', slug: 'special-packages', name: 'Special Packages' }]);
  const services = Array.from({ length: 6 }, (_, i) => ({
    id: String(i), name: 'Treatment ' + i, price: 400, isAvailable: i !== 5,
  }));
  fetchCustomPackage.mockResolvedValue({
    sizes: [4, 5], prices: { 4: 899, 5: 1299 },
    servicesBySize: { 4: services, 5: [...services.slice(1, 5), { id: '6', name: 'Treatment 6', price: 400 }] },
  });
  render(<MemoryRouter initialEntries={['/services?category=special-packages']}><Services /></MemoryRouter>);
  const choices = await screen.findAllByRole('checkbox');
  expect(choices).toHaveLength(6);
  expect(choices[5]).toBeDisabled();
  choices.slice(0, 4).forEach(input => fireEvent.click(input));
  fireEvent.click(screen.getByText('Add package to cart'));
  expect(cart.addToCart).toHaveBeenCalledWith(expect.objectContaining({
    packageServiceIds: ['0', '1', '2', '3'], price: 899, originalPrice: 1600,
  }), 'service');
  fireEvent.click(screen.getByText(/Premium 5/));
  expect(screen.queryByLabelText('Treatment 0')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Treatment 1')).toBeChecked();
  fireEvent.click(screen.getByLabelText('Treatment 4'));
  fireEvent.click(screen.getByLabelText('Treatment 6'));
  fireEvent.click(screen.getByText('Add package to cart'));
  expect(cart.addToCart).toHaveBeenLastCalledWith(expect.objectContaining({
    packageServiceIds: ['1', '2', '3', '4', '6'], price: 1299, originalPrice: 2000,
  }), 'service');
});

test('opens the remaining tier after Premium 4 is disabled', async () => {
  useCart.mockReturnValue({ serviceItems: [], setCartType: jest.fn() });
  fetchCategories.mockResolvedValue([{ id: 'packages', slug: 'special-packages', name: 'My bundles' }]);
  fetchCustomPackage.mockResolvedValue({ sizes: [5], prices: { 5: 1299 }, servicesBySize: { 5: [] } });
  render(<MemoryRouter initialEntries={['/services?category=special-packages']}><Services /></MemoryRouter>);
  expect(await screen.findByText(/Premium 5/)).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByText(/Premium 4/)).not.toBeInTheDocument();
  expect(screen.getByText(/Select services/)).toBeDisabled();
});

test('a disabled builder link shows an unavailable message instead of a different category', async () => {
  useCart.mockReturnValue({ serviceItems: [], setCartType: jest.fn() });
  fetchCategories.mockResolvedValue([{ id: 'regular', name: 'Waxing' }]);
  render(<MemoryRouter initialEntries={['/services?category=special-packages']}><Services /></MemoryRouter>);
  expect(await screen.findByText(/Special packages are currently unavailable/)).toBeInTheDocument();
  expect(screen.queryByText(/Build your package/)).not.toBeInTheDocument();
});
