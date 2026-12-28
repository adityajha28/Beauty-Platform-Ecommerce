import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useReducedMotion } from 'framer-motion';
import { getHeroOffers } from '../../services/cmsService';
import HeroOfferCarousel from './HeroOfferCarousel';
import useOperationsStatus from '../../hooks/useOperationsStatus';
jest.mock('../../hooks/useOperationsStatus', () => jest.fn());

jest.mock('../../services/cmsService', () => ({ getHeroOffers: jest.fn() }));
jest.mock('framer-motion', () => ({ useReducedMotion: jest.fn() }));
const items = [
  { id: 'welcome-service', title: '15% off your first 3 service bookings', code: 'FIRST15', badge: 'NEW CUSTOMERS', link: '/services' },
  { id: 'promotion-test', title: 'Festive beauty', code: 'FESTIVE', badge: 'SPECIAL', link: '/products' },
];
const mount = async () => { await act(async () => render(<MemoryRouter><HeroOfferCarousel /></MemoryRouter>)); };
const tick = async (ms) => { await act(async () => jest.advanceTimersByTime(ms)); };

beforeEach(() => {
  useOperationsStatus.mockReturnValue({ productStoreEnabled: true });
  jest.useFakeTimers();
  getHeroOffers.mockReset().mockResolvedValue(items);
  useReducedMotion.mockReturnValue(false);
});
afterEach(() => jest.useRealTimers());

test('only service promotions remain when the store is hidden', async () => {
  useOperationsStatus.mockReturnValue({ productStoreEnabled: false });
  await mount();
  expect(screen.getByRole('link')).toHaveAttribute('href', '/services');
  expect(screen.queryByRole('button', { name: 'Next offer' })).toBeNull();
});

test('rotates both offer types, exposes current links/codes, and supports pause and manual navigation', async () => {
  await mount();
  expect(screen.getByRole('link')).toHaveAttribute('href', '/services');
  expect(screen.getByRole('link')).toHaveTextContent('FIRST15');
  await tick(5000);
  expect(screen.getByRole('link')).toHaveAttribute('href', '/products');
  expect(screen.getByRole('link')).toHaveTextContent('FESTIVE');
  fireEvent.click(screen.getByRole('button', { name: 'Pause offers' }));
  await tick(5000);
  expect(screen.getByRole('link')).toHaveAttribute('href', '/products');
  fireEvent.click(screen.getByRole('button', { name: 'Next offer' }));
  expect(screen.getByRole('link')).toHaveAttribute('href', '/services');
  fireEvent.click(screen.getByRole('button', { name: 'Previous offer' }));
  expect(screen.getByRole('link')).toHaveAttribute('href', '/products');
});

test('hover and keyboard focus pause rotation; swiping advances without trapping vertical scrolling', async () => {
  await mount();
  const carousel = screen.getByRole('region', { name: 'Latest offers' });
  fireEvent.mouseEnter(carousel);
  await tick(5000);
  expect(screen.getByRole('link')).toHaveAttribute('href', '/services');
  fireEvent.mouseLeave(carousel);
  fireEvent.focus(screen.getByRole('link'));
  await tick(5000);
  expect(screen.getByRole('link')).toHaveAttribute('href', '/services');
  const window = carousel.querySelector('.hero-offer-window');
  fireEvent.touchStart(window, { touches: [{ clientX: 200, clientY: 30 }] });
  fireEvent.touchEnd(window, { changedTouches: [{ clientX: 190, clientY: 130 }] });
  expect(screen.getByRole('link')).toHaveAttribute('href', '/services');
  fireEvent.touchStart(window, { touches: [{ clientX: 200, clientY: 30 }] });
  fireEvent.touchEnd(window, { changedTouches: [{ clientX: 100, clientY: 30 }] });
  expect(screen.getByRole('link')).toHaveAttribute('href', '/products');
});

test('reduced motion disables autoplay while preserving manual controls', async () => {
  useReducedMotion.mockReturnValue(true);
  await mount();
  await tick(10000);
  expect(screen.getByRole('link')).toHaveAttribute('href', '/services');
  expect(screen.queryByRole('button', { name: 'Pause offers' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Next offer' }));
  expect(screen.getByRole('link')).toHaveAttribute('href', '/products');
});

test('refreshes admin changes on focus and removes an empty or unavailable feed', async () => {
  await mount();
  getHeroOffers.mockResolvedValueOnce([{ ...items[0], code: 'EDITED15' }]);
  await act(async () => fireEvent.focus(window));
  expect(screen.getByRole('link')).toHaveTextContent('EDITED15');
  expect(screen.queryByRole('button', { name: 'Next offer' })).not.toBeInTheDocument();
  getHeroOffers.mockResolvedValueOnce([]);
  await act(async () => fireEvent.focus(window));
  expect(screen.queryByRole('region')).not.toBeInTheDocument();
  getHeroOffers.mockResolvedValueOnce(items);
  await tick(60000);
  expect(screen.getByRole('region')).toBeInTheDocument();
  getHeroOffers.mockRejectedValueOnce(new Error('offline'));
  await act(async () => fireEvent.focus(window));
  expect(screen.queryByRole('region')).not.toBeInTheDocument();
});
