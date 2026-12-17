import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { DemoControls } from './DemoControls';
import { useBoardStore } from './game/boardStore';

describe('DemoControls', () => {
  beforeEach(() => {
    act(() => {
      useBoardStore.getState().reset();
      useBoardStore.setState({ playing: false, orientation: 'w' });
    });
  });

  it('«Ход» делает полуход и показывает SAN', () => {
    render(<DemoControls />);
    expect(screen.getByText('Начальная позиция')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ход' }));
    expect(screen.getByText('1. e4')).toBeInTheDocument();
  });

  it('пауза и разворот доски', () => {
    render(<DemoControls />);
    fireEvent.click(screen.getByRole('button', { name: 'Играть' }));
    expect(useBoardStore.getState().playing).toBe(true);
    expect(screen.getByRole('button', { name: 'Ход' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Перевернуть' }));
    expect(useBoardStore.getState().orientation).toBe('b');
    expect(screen.getByRole('button', { name: 'Перевернуть' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('шах отмечается в сторе', () => {
    render(<DemoControls />);
    const { step } = useBoardStore.getState();
    act(() => {
      for (let i = 0; i < 21; i++) step(); // …Bxb5+
    });
    expect(useBoardStore.getState().checked).toBe('b');
    expect(useBoardStore.getState().captured).toMatchObject({ kind: 'p', color: 'b' });
  });
});
