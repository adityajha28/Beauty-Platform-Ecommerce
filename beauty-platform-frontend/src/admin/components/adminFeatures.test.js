import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import AdminImageField from './AdminImageField';
import FirstUserOffersPanel from './FirstUserOffersPanel';
import Services from '../pages/Services/Services';
import Products from '../pages/Products/Products';
import Content from '../pages/Content/Content';
import Offers from '../pages/Offers/Offers';
import * as api from '../services/adminApi';

jest.mock('../services/adminApi', () => ({
  uploadImage: jest.fn(), getFirstUserOffers: jest.fn(), saveFirstUserOffers: jest.fn(),
  listServiceCategories: jest.fn(), listServices: jest.fn(), saveServiceCategory: jest.fn(), saveService: jest.fn(),
  listProductCategories: jest.fn(), listProducts: jest.fn(), saveProductCategory: jest.fn(), saveProduct: jest.fn(),
  listHeroSlides: jest.fn(), listMakeupBanners: jest.fn(), saveHeroSlide: jest.fn(), saveMakeupBanner: jest.fn(),
  listOffers: jest.fn(), saveOffer: jest.fn(),
}));
jest.mock('../layout/AdminLayout', () => ({ children }) => <main>{children}</main>);

const defaults = {
  service: { isActive: true, discountPercent: 15, maxUses: 3, code: 'ORAYA-SVC' },
  product: { isActive: true, discountPercent: 10, maxUses: 3, code: 'ORAYA-PROD' },
};
const photo = () => new File(['photo'], 'salon.png', { type: 'image/png' });
const uploadedUrl = 'http://localhost:5000/media/photo.png';

beforeEach(() => {
  jest.resetAllMocks();
  Object.entries(api).forEach(([key, fn]) => { if (key.startsWith('list')) fn.mockResolvedValue([]); });
  api.getFirstUserOffers.mockResolvedValue({ offers: defaults });
});

test('upload errors preserve the existing image and allow retry', async () => {
  const onChange = jest.fn();
  const onBusy = jest.fn();
  api.uploadImage.mockRejectedValueOnce({ response: { data: { message: 'Upload failed' } } });
  api.uploadImage.mockResolvedValueOnce({ url: uploadedUrl });
  render(<AdminImageField value="https://example.com/original.jpg" onChange={onChange} onUploadingChange={onBusy} />);
  fireEvent.change(screen.getByLabelText('Or upload a photo'), { target: { files: [photo()] } });
  expect(await screen.findByRole('alert')).toHaveTextContent('Upload failed');
  expect(onChange).not.toHaveBeenCalled();
  expect(screen.getByAltText('Selected preview')).toHaveAttribute('src', 'https://example.com/original.jpg');
  fireEvent.change(screen.getByLabelText('Or upload a photo'), { target: { files: [photo()] } });
  await waitFor(() => expect(onChange).toHaveBeenCalledWith(uploadedUrl));
  expect(onBusy).toHaveBeenLastCalledWith(false);
});

test('invalid or oversized images never reach the upload API', () => {
  render(<AdminImageField onChange={jest.fn()} />);
  for (const file of [new File(['svg'], 'bad.svg', { type: 'image/svg+xml' }),
    new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' })]) {
    fireEvent.change(screen.getByLabelText('Or upload a photo'), { target: { files: [file] } });
    expect(screen.getByRole('alert')).toHaveTextContent('up to 5 MB');
  }
  expect(api.uploadImage).not.toHaveBeenCalled();
});

test('closing an upload aborts the request and prevents a late form update', async () => {
  let resolve;
  const onChange = jest.fn();
  api.uploadImage.mockImplementation(() => new Promise((done) => { resolve = done; }));
  const { unmount } = render(<AdminImageField onChange={onChange} />);
  fireEvent.change(screen.getByLabelText('Or upload a photo'), { target: { files: [photo()] } });
  const signal = api.uploadImage.mock.calls[0][1];
  unmount();
  expect(signal.aborted).toBe(true);
  await act(async () => resolve({ url: uploadedUrl }));
  expect(onChange).not.toHaveBeenCalled();
});

test.each([
  ['service category', Services, null, /Add category/, 'saveServiceCategory'],
  ['service', Services, 'Services', /Add service/, 'saveService'],
  ['product category', Products, null, /Add category/, 'saveProductCategory'],
  ['product', Products, 'Products', /Add product/, 'saveProduct'],
  ['hero slide', Content, null, /Add slide/, 'saveHeroSlide'],
  ['makeup banner', Content, 'Makeup banners', /Add banner/, 'saveMakeupBanner'],
  ['offer', Offers, null, /Add offer/, 'saveOffer'],
])('%s saves its uploaded URL and prevents saving during upload', async (name, Page, tab, add, saveMethod) => {
  let resolve;
  api.uploadImage.mockImplementation(() => new Promise((done) => { resolve = done; }));
  await act(async () => render(<Page />));
  if (tab) fireEvent.click(screen.getByRole('button', { name: tab, exact: true }));
  fireEvent.click(screen.getByRole('button', { name: add }));
  fireEvent.change(screen.getByLabelText('Or upload a photo'), { target: { files: [photo()] } });
  expect(screen.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await act(async () => resolve({ url: uploadedUrl }));
  expect(screen.getByLabelText('Image URL')).toHaveValue(uploadedUrl);
  const save = screen.getByRole('button', { name: 'Save', exact: true });
  expect(save).toBeEnabled();
  fireEvent.submit(save.closest('form'));
  await waitFor(() => expect(api[saveMethod]).toHaveBeenCalledWith(expect.objectContaining({ image: uploadedUrl })));
});

test('offer destinations provide Services and Products and persist the selection', async () => {
  await act(async () => render(<Offers />));
  fireEvent.click(screen.getByRole('button', { name: /Add offer/ }));
  const select = screen.getByLabelText('Link destination');
  expect(within(select).getAllByRole('option').map((option) => option.value)).toEqual(['/services', '/products']);
  fireEvent.change(select, { target: { value: '/products' } });
  fireEvent.submit(select.closest('form'));
  await waitFor(() => expect(api.saveOffer).toHaveBeenCalledWith(expect.objectContaining({ link: '/products' })));
});

test.each([
  [Services, 'Services', /Add service/, 'Available for booking', 'saveService'],
  [Products, 'Products', /Add product/, 'In stock / available for ordering', 'saveProduct'],
])('availability can be disabled without hiding the catalog item', async (Page, tab, add, label, method) => {
  await act(async () => render(<Page />));
  fireEvent.click(screen.getByRole('button', { name: tab, exact: true }));
  fireEvent.click(screen.getByRole('button', { name: add }));
  fireEvent.click(screen.getByLabelText(label));
  const save = screen.getByRole('button', { name: 'Save', exact: true });
  fireEvent.submit(save.closest('form'));
  await waitFor(() => expect(api[method]).toHaveBeenCalledWith(expect.objectContaining({ isAvailable: false, isActive: true })));
});

test('welcome rules load, allow different limits, and persist disabled offers', async () => {
  api.saveFirstUserOffers.mockImplementation(async (offers) => ({ offers }));
  render(<FirstUserOffersPanel />);
  const service = await screen.findByRole('group', { name: 'Service bookings' });
  const product = screen.getByRole('group', { name: 'Product orders' });
  expect(within(service).getByLabelText('Discount (%)')).toHaveValue(15);
  expect(within(product).getByLabelText('Discount (%)')).toHaveValue(10);
  expect(within(service).getByLabelText('Coupon code')).toHaveValue('ORAYA-SVC');
  fireEvent.change(within(service).getByLabelText('Coupon code'), { target: { value: 'welcome20' } });
  fireEvent.change(within(service).getByLabelText('Discount (%)'), { target: { value: '20' } });
  fireEvent.change(within(service).getByLabelText('First eligible bookings'), { target: { value: '2' } });
  fireEvent.click(within(product).getByLabelText('Enabled'));
  fireEvent.click(screen.getByRole('button', { name: 'Save welcome offers' }));
  await screen.findByText(/Welcome offers saved/);
  expect(api.saveFirstUserOffers).toHaveBeenCalledWith({
    service: { isActive: true, discountPercent: 20, maxUses: 2, code: 'WELCOME20' },
    product: { ...defaults.product, isActive: false },
  });
});

test('failed welcome-rule saves show the failure without claiming success', async () => {
  api.saveFirstUserOffers.mockRejectedValue(new Error('offline'));
  render(<FirstUserOffersPanel />);
  fireEvent.click(await screen.findByRole('button', { name: 'Save welcome offers' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not save welcome offers');
  expect(screen.queryByText(/Welcome offers saved/)).not.toBeInTheDocument();
});
