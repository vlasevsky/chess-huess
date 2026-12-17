import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSettings } from '@/features/settings/settingsStore';
import { useSceneStore } from '../game/sceneStore';
import { Board2D, boardSquares } from './Board2D';

afterEach(() => {
  const s = useSceneStore.getState();
  s.setOnSquare(null);
  s.setOrientation('w');
  s.loadMoves([]);
});

describe('boardSquares', () => {
  it('за белых a8 слева сверху, за чёрных — h1', () => {
    expect(boardSquares('w')[0]).toBe('a8');
    expect(boardSquares('w').at(-1)).toBe('h1');
    expect(boardSquares('b')[0]).toBe('h1');
    expect(boardSquares('b').at(-1)).toBe('a8');
  });
});

describe('Board2D', () => {
  it('показывает позицию из sceneStore и подсвечивает последний ход', () => {
    useSceneStore.getState().loadMoves([['e2e4', 'e4']]);
    render(<Board2D />);
    expect(screen.getAllByRole('button')).toHaveLength(64);
    expect(screen.getByRole('button', { name: 'e4, белый пешка' })).toHaveClass('last');
    expect(screen.getByRole('button', { name: 'e2' })).toHaveClass('last');
    expect(screen.getByRole('button', { name: 'e8, чёрный король' })).toBeInTheDocument();
  });

  it('без обработчика клетки неактивны, с обработчиком клик уходит в onSquare', () => {
    const { rerender } = render(<Board2D />);
    expect(screen.getByRole('button', { name: 'e2, белый пешка' })).toBeDisabled();

    const onSquare = vi.fn();
    useSceneStore.getState().setOnSquare(onSquare);
    rerender(<Board2D />);
    fireEvent.click(screen.getByRole('button', { name: 'e2, белый пешка' }));
    expect(onSquare).toHaveBeenCalledWith('e2');
  });

  it('показывает выбор и цели хода', () => {
    useSceneStore.getState().setInput({ selected: 'g1', targets: ['f3', 'h3'] });
    render(<Board2D />);
    expect(screen.getByRole('button', { name: 'g1, белый конь' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'f3' })).toHaveClass('target');
  });

  it('«Показывать доступные ходы» выкл. — цели хода не подсвечиваются', () => {
    useSceneStore.getState().setInput({ selected: 'e2', targets: ['e3', 'e4'] });
    const { rerender } = render(<Board2D />);
    expect(screen.getByRole('button', { name: 'e4' })).toHaveClass('target');
    useSettings.getState().setShowMoves(false);
    rerender(<Board2D />);
    expect(screen.getByRole('button', { name: 'e4' })).not.toHaveClass('target');
    expect(screen.getByRole('button', { name: 'e2, белый пешка' })).toHaveClass('selected');
    useSettings.getState().setShowMoves(true);
    useSceneStore.getState().setInput({ selected: null, targets: [] });
  });
});
