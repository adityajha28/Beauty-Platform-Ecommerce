import { fireEvent, render, screen, within } from '@testing-library/react';
import AdminServices from './Services';
import { listServiceCategories, listServices, saveServiceCategory } from '../../services/adminApi';

jest.mock('../../layout/AdminLayout', () => ({ children }) => <main>{children}</main>);
jest.mock('../../services/adminApi', () => ({
  listServiceCategories: jest.fn(), listServices: jest.fn(), saveServiceCategory: jest.fn(),
}));

test('protects the system category and only offers regular categories for new or existing services', async () => {
  const system = { id: 'pkg', name: 'Bundles', slug: 'special-packages', isActive: true };
  listServiceCategories.mockResolvedValue([system, { id: 'salon', name: 'Salon' }]);
  listServices.mockResolvedValue([{ id: 'a', name: 'Facial', categoryId: 'pkg' }]);
  saveServiceCategory.mockImplementation(async category => category);
  render(<AdminServices />);
  const row = within((await screen.findByText('Bundles')).closest('tr'));
  expect(row.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  fireEvent.click(row.getByRole('button', { name: 'Disable' }));
  expect(await row.findByRole('button', { name: 'Enable' })).toBeEnabled();
  expect(saveServiceCategory).toHaveBeenCalledWith({ ...system, isActive: false });
  fireEvent.click(row.getByRole('button', { name: 'Edit' }));
  expect(screen.getByLabelText('Slug')).toHaveAttribute('readonly');
  fireEvent.click(screen.getByText('Cancel'));
  fireEvent.click(screen.getByRole('button', { name: 'Services' }));
  expect(screen.getByText('Choose a regular category')).toBeInTheDocument();
  for (const action of ['Edit', '+ Add service']) {
    fireEvent.click(screen.getByRole('button', { name: action }));
    const category = screen.getByLabelText('Category');
    expect(category).toHaveValue('');
    expect(within(category).getByText('Salon')).toBeInTheDocument();
    expect(within(category).queryByText('Bundles')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Cancel'));
  }
});
