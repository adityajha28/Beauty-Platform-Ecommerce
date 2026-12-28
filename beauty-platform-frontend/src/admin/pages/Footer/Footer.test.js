import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AdminFooter from './Footer';
import Footer from '../../../components/Footer/Footer';
import defaults from '../../../constants/footerDefaults.json';
import { getFooterSettings, saveFooterSettings } from '../../services/adminApi';
import { getFooterSettings as getPublicFooter } from '../../../services/cmsService';

jest.mock('../../layout/AdminLayout', () => ({ children }) => <main>{children}</main>);
jest.mock('../../services/adminApi', () => ({ getFooterSettings: jest.fn(), saveFooterSettings: jest.fn(), uploadImage: jest.fn() }));
jest.mock('../../../services/cmsService', () => ({ getFooterSettings: jest.fn() }));

beforeEach(() => {
  jest.resetAllMocks();
  getFooterSettings.mockResolvedValue(defaults);
  saveFooterSettings.mockImplementation(async (value) => value);
  getPublicFooter.mockResolvedValue(defaults);
});

test('previews the unsaved draft in both layouts without publishing or loading public data', async () => {
  render(<MemoryRouter><AdminFooter /></MemoryRouter>);
  const description = await screen.findByLabelText('Brand description');
  const save = screen.getByRole('button', { name: 'Save footer' });
  expect(save).toBeDisabled();
  fireEvent.change(description, { target: { value: 'A preview of our new description' } });
  expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
  const live = screen.getByRole('complementary', { name: 'Live footer preview' });
  expect(within(live).getByText('A preview of our new description')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Call to action'));
  fireEvent.click(screen.getByLabelText('Show call to action'));
  fireEvent.click(screen.getByRole('button', { name: 'Preview footer' }));
  const dialog = await screen.findByRole('dialog', { name: 'Footer preview' });
  for (const layout of ['Mobile', 'Desktop']) {
    const button = within(dialog).getByRole('button', { name: layout });
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(within(dialog).getByText('A preview of our new description')).toBeInTheDocument();
    expect(within(dialog).queryByText(defaults.ctaTitle)).not.toBeInTheDocument();
    expect(within(dialog).getByText('Salon Services').closest('[inert]')).toBeTruthy();
  }
  fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  expect(description).toHaveValue('A preview of our new description');
  expect(save).toBeEnabled();
  expect(saveFooterSettings).not.toHaveBeenCalled();
  expect(getPublicFooter).not.toHaveBeenCalled();
});

test('reveals incomplete link fields when saving a collapsed section', async () => {
  render(<MemoryRouter><AdminFooter /></MemoryRouter>);
  const toggle = await screen.findByText('Explore links');
  fireEvent.click(toggle);
  fireEvent.click(screen.getByRole('button', { name: 'Add explore link' }));
  fireEvent.click(toggle);
  expect(toggle.closest('details')).not.toHaveAttribute('open');
  const form = toggle.closest('form');
  expect(form.checkValidity()).toBe(false);
  expect(toggle.closest('details')).toHaveAttribute('open');
  expect(saveFooterSettings).not.toHaveBeenCalled();
});

test('admin edits footer contacts, text, social links and order, then saves the complete settings', async () => {
  render(<MemoryRouter><AdminFooter /></MemoryRouter>);
  fireEvent.change(await screen.findByLabelText('Contact email'), { target: { value: 'new@example.com' } });
  fireEvent.change(screen.getByLabelText('Brand description'), { target: { value: 'New description' } });
  fireEvent.change(screen.getByLabelText('Contact address'), { target: { value: 'New address' } });
  fireEvent.click(screen.getByLabelText('Show call to action'));
  fireEvent.click(screen.getByRole('button', { name: 'Move Explore links 2 up' }));
  const socials = screen.getByRole('region', { name: 'Social media links' });
  fireEvent.click(within(socials).getByRole('button', { name: 'Add social media link' }));
  const row = within(socials).getByRole('group', { name: 'Social media links 4' });
  fireEvent.change(within(row).getByLabelText('Label'), { target: { value: 'YouTube' } });
  fireEvent.change(within(row).getByLabelText('Destination'), { target: { value: 'https://youtube.com/@oraya' } });
  fireEvent.change(within(row).getByLabelText('Icon'), { target: { value: 'youtube' } });
  fireEvent.click(within(socials).getAllByLabelText('Visible')[0]);
  fireEvent.click(screen.getByRole('button', { name: 'Save footer' }));
  await screen.findByText(/Footer saved/);
  const saved = saveFooterSettings.mock.calls[0][0];
  expect(saved).toEqual(expect.objectContaining({ email: 'new@example.com', address: 'New address', description: 'New description', ctaEnabled: false }));
  expect(saved.exploreLinks[0].url).toBe('/services');
  expect(saved.socialLinks[0].isActive).toBe(false);
  expect(saved.socialLinks[3]).toEqual({ label: 'YouTube', url: 'https://youtube.com/@oraya', icon: 'youtube', isActive: true });
});

test('failed saves preserve edits and failed loading can be retried', async () => {
  getFooterSettings.mockRejectedValueOnce(new Error('offline'));
  saveFooterSettings.mockRejectedValueOnce(new Error('offline'));
  render(<MemoryRouter><AdminFooter /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Retry loading footer' }));
  fireEvent.change(await screen.findByLabelText('Contact email'), { target: { value: 'keep@example.com' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save footer' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not save');
  expect(screen.getByLabelText('Contact email')).toHaveValue('keep@example.com');
  expect(screen.queryByText(/Footer saved/)).not.toBeInTheDocument();
});

test('storefront renders saved contacts, custom text and links, preserving empty or disabled sections', async () => {
  const value = { ...defaults, email: 'saved@example.com', address: 'Edited address', description: 'Edited text', ctaEnabled: false,
    exploreLinks: [], legalLinks: [], socialLinks: [{ label: 'Hidden Facebook', url: 'https://facebook.com', icon: 'facebook', isActive: false }],
    careLinks: [{ label: 'Our channel', url: 'https://youtube.com/@oraya', isActive: true }], copyrightText: '© {year} Custom' };
  getPublicFooter.mockResolvedValueOnce(value);
  render(<MemoryRouter><Footer /></MemoryRouter>);
  expect(await screen.findByText('Edited text')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'saved@example.com' })).toHaveAttribute('href', 'mailto:saved@example.com');
  expect(screen.getByText(/Edited address/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Our channel' })).toHaveAttribute('rel', 'noopener noreferrer');
  expect(screen.queryByRole('link', { name: 'Hidden Facebook' })).not.toBeInTheDocument();
  expect(screen.queryByText('Explore')).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Book Now' })).not.toBeInTheDocument();
  expect(screen.getByText(`© ${new Date().getFullYear()} Custom`)).toBeInTheDocument();
  getPublicFooter.mockResolvedValueOnce({ ...value, description: 'Refreshed text' });
  await act(async () => fireEvent.focus(window));
  await waitFor(() => expect(screen.getByText('Refreshed text')).toBeInTheDocument());
});

test('preview does not fetch settings or make unsafe draft destinations clickable', () => {
  render(<MemoryRouter><Footer settings={{ ...defaults, careLinks: [{ label: 'Unsafe draft', url: 'javascript:alert(1)', isActive: true }] }} /></MemoryRouter>);
  expect(screen.getByText('Unsafe draft')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Unsafe draft' })).not.toBeInTheDocument();
  expect(getPublicFooter).not.toHaveBeenCalled();
});
