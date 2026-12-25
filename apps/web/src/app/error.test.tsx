import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import ErrorPage from './error';

it('экран упал: русский текст, «Повторить» и выход на главную (CHE-276)', () => {
  const reset = vi.fn();
  render(<ErrorPage reset={reset} />);
  expect(screen.getByRole('alert')).toHaveTextContent('Страница не открылась');
  fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
  expect(reset).toHaveBeenCalledOnce();
  expect(screen.getByRole('link', { name: 'На главную' })).toHaveAttribute('href', '/');
});
