import { fireEvent, render, screen } from '@testing-library/react';
import CatalogImage from './CatalogImage';

test('a failed catalog photo keeps an accessible fallback and recovers when the URL changes', () => {
  const { rerender } = render(<CatalogImage src="/missing.jpg" alt="Gold Facial" />);
  fireEvent.error(screen.getByRole('img', { name: 'Gold Facial' }));
  expect(screen.getByRole('img', { name: 'Gold Facial' }).tagName).toBe('SPAN');
  rerender(<CatalogImage src="/replacement.jpg" alt="Gold Facial" />);
  expect(screen.getByRole('img', { name: 'Gold Facial' }).tagName).toBe('IMG');
  expect(screen.getByRole('img', { name: 'Gold Facial' })).toHaveAttribute('src', '/replacement.jpg');
});
