import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import NotFound from './pages/NotFound/NotFound';

test('unknown routes show the recovery page and return visitors home', () => {
  render(<MemoryRouter initialEntries={['/missing']}><Routes>
    <Route path="/" element={<h1>Home</h1>} />
    <Route path="*" element={<NotFound />} />
  </Routes></MemoryRouter>);
  expect(screen.getByRole('heading', { name: /page not found/i })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /home/i }));
  expect(screen.getByRole('heading', { name: 'Home' })).toBeInTheDocument();
});
