import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import NotFound from './not-found';

describe('NotFound', () => {
  it('показывает текст и ссылку на главную', () => {
    render(<NotFound />);
    expect(screen.getByRole('heading', { name: 'Такой клетки нет на доске' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'На главную' })).toHaveAttribute('href', '/');
  });
});
