import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// WebGL в jsdom нет — подменяем саму сцену.
vi.mock('@/components/scene/SceneLoader', () => ({
  SceneLoader: () => <div data-testid="scene-stub" />,
}));

import HomePage from './page';

describe('HomePage', () => {
  it('рендерит заголовок и контейнер сцены', () => {
    render(<HomePage />);
    expect(screen.getByRole('heading', { name: 'Магические шахматы' })).toBeInTheDocument();
    expect(screen.getByLabelText('3D-сцена')).toContainElement(screen.getByTestId('scene-stub'));
  });

  it('кнопка «Вдвоём» ведёт на /local', () => {
    render(<HomePage />);
    expect(screen.getByRole('link', { name: 'Вдвоём' })).toHaveAttribute('href', '/local');
  });

  it('кнопка «Против ИИ» ведёт на /ai', () => {
    render(<HomePage />);
    expect(screen.getByRole('link', { name: 'Против ИИ' })).toHaveAttribute('href', '/ai');
  });

  it('ссылка «О проекте» (исходники Stockfish, GPLv3) видна на главной', () => {
    render(<HomePage />);
    expect(screen.getByRole('link', { name: 'О проекте' })).toHaveAttribute('href', '/about');
  });
});
