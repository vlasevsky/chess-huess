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
    expect(screen.getByRole('heading', { name: 'Chess Huess' })).toBeInTheDocument();
    expect(screen.getByLabelText('3D-сцена')).toContainElement(screen.getByTestId('scene-stub'));
  });
});
