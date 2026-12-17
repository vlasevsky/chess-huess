import { fireEvent, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const webgl = vi.hoisted(() => ({ available: false, scene: 'throw' as 'throw' | 'lose' }));
vi.mock('./webgl', () => ({ webglSupported: () => webgl.available }));
// Вместо настоящей сцены: Canvas, который не смог создать контекст ('throw'), или потерял его ('lose').
vi.mock('./Scene', () => ({
  Scene: function FakeScene({ onContextLost }: { onContextLost?: () => void }) {
    if (webgl.scene === 'throw') throw new Error('Error creating WebGL context.');
    useEffect(() => {
      if (webgl.scene === 'lose') onContextLost?.();
    }, [onContextLost]);
    return <div data-testid="scene-3d" />;
  },
}));

import { SceneLoader } from './SceneLoader';
import { useSceneStore } from './game/sceneStore';

beforeEach(() => {
  webgl.available = false;
  webgl.scene = 'throw';
});
afterEach(() => vi.restoreAllMocks());

describe('SceneLoader без WebGL', () => {
  it('показывает сообщение и 2D-доску вместо белого экрана', async () => {
    render(<SceneLoader />);
    expect(await screen.findByRole('alert')).toHaveTextContent('3D-сцена недоступна');
    expect(screen.getByRole('group', { name: 'Шахматная доска' })).toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(64);
  });

  it('в режиме play оставляет панели партии', async () => {
    render(
      <SceneLoader mode="play">
        <p>Ваш ход</p>
      </SceneLoader>,
    );
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Ваш ход')).toBeInTheDocument();
  });

  it('если WebGL есть, но рендер упал при создании, тоже переключается на 2D', async () => {
    webgl.available = true;
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<SceneLoader />);
    expect(await screen.findByRole('alert', {}, { timeout: 3000 })).toHaveTextContent('3D-сцена недоступна');
    error.mockRestore();
  });

  it('при потере контекста показывает сообщение и даёт перезапустить 3D', async () => {
    webgl.available = true;
    webgl.scene = 'lose';
    render(<SceneLoader />);
    expect(await screen.findByRole('alert')).toHaveTextContent('3D-сцена сбросилась');
    webgl.scene = 'throw';
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fireEvent.click(screen.getByRole('button', { name: 'Перезапустить 3D' }));
    // Повторный запуск снова не удался — остаёмся на 2D, но уже с сообщением «недоступна».
    expect(await screen.findByText('3D-сцена недоступна', {}, { timeout: 3000 })).toBeInTheDocument();
  });
});

describe('SceneLoader: ориентация', () => {
  it('проп orientation разворачивает доску за чёрных, по умолчанию белые внизу', async () => {
    const { rerender } = render(<SceneLoader mode="play" orientation="b" />);
    await screen.findByRole('alert');
    expect(useSceneStore.getState().orientation).toBe('b');
    expect(screen.getAllByRole('button')[0]).toHaveAccessibleName(/^h1/);
    rerender(<SceneLoader mode="play" />);
    expect(useSceneStore.getState().orientation).toBe('w');
  });
});
