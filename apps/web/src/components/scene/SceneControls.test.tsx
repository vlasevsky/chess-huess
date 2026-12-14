import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { SceneControls } from './SceneControls';
import { useSceneStore } from './game/sceneStore';

describe('SceneControls', () => {
  beforeEach(() => {
    act(() => {
      useSceneStore.getState().reset();
      useSceneStore.setState({ playing: false, camera: 'player' });
    });
  });

  it('«Ход» делает полуход и показывает SAN', () => {
    render(<SceneControls />);
    expect(screen.getByText('Начальная позиция')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ход' }));
    expect(screen.getByText('1. e4')).toBeInTheDocument();
  });

  it('пауза и пресеты камеры', () => {
    render(<SceneControls />);
    fireEvent.click(screen.getByRole('button', { name: 'Играть' }));
    expect(useSceneStore.getState().playing).toBe(true);
    expect(screen.getByRole('button', { name: 'Ход' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Сверху' }));
    expect(useSceneStore.getState().camera).toBe('top');
    expect(screen.getByRole('button', { name: 'Сверху' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('шах отмечается в сторе', () => {
    render(<SceneControls />);
    const { step } = useSceneStore.getState();
    act(() => {
      for (let i = 0; i < 21; i++) step(); // …Bxb5+
    });
    expect(useSceneStore.getState().checked).toBe('b');
    expect(useSceneStore.getState().captured).toMatchObject({ kind: 'p', color: 'b' });
  });
});
