import { fireEvent, render, screen } from '@testing-library/react';
import SpecialPackages from './SpecialPackages';
import { getSpecialPackages, saveSpecialPackages } from '../../services/adminApi';

jest.mock('../../services/adminApi', () => ({
  getSpecialPackages: jest.fn(),
  saveSpecialPackages: jest.fn(),
}));

test('edits both prices and keeps selected services across filters', async () => {
  getSpecialPackages.mockResolvedValue({
    revision: 2, prices: { 4: 999, 5: 999 }, enabled: { 4: true, 5: true }, serviceIdsBySize: { 4: ['a'], 5: ['a'] },
  });
  saveSpecialPackages.mockImplementation(async config => config);
  render(<SpecialPackages categories={[{ id: 'pkg', slug: 'special-packages' }]} services={[
    { id: 'a', name: 'Manicure', price: 400 },
    { id: 'b', name: 'Facial', price: 500 },
    { id: 'c', name: 'Existing bundle', isPackage: true },
  ]} />);
  expect(await screen.findByLabelText('Manicure for Premium 4')).toBeChecked();
  expect(screen.getByLabelText('Manicure for Premium 5')).toBeChecked();
  expect(screen.queryByText('Existing bundle')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Premium 4 total price'), { target: { value: '899' } });
  fireEvent.change(screen.getByLabelText('Premium 5 total price'), { target: { value: '1299' } });
  fireEvent.click(screen.getByLabelText('Enable Premium 4'));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'fac' } });
  fireEvent.click(screen.getByLabelText('Facial for Premium 5'));
  fireEvent.click(screen.getByRole('button', { name: 'Save packages' }));
  expect(await screen.findByRole('status')).toHaveTextContent('saved');
  expect(saveSpecialPackages).toHaveBeenCalledWith({
    revision: 2, prices: { 4: 899, 5: 1299 }, enabled: { 4: false, 5: true }, serviceIdsBySize: { 4: ['a'], 5: ['a', 'b'] },
  });
});
