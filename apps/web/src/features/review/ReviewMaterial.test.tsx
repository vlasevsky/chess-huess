import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PlateMaterial, useMaterial } from '@/components/game/Material';
import { useReviewFen } from './hooks';
import { buildReviewGame } from './model';
import { setReviewAnalyzer, useReviewStore } from './reviewStore';

/**
 * Партия со взятиями:
 * 1. e4 d5  2. exd5 (белые +1, взяли пешку)  2... Qxd5 (равно, у обоих по пешке)
 * 3. Nc3 Qa5  4. d4 c6  5. Nf3 Bg4  6. Bd2 Bxf3 (чёрные взяли коня, +3)  7. Qxf3 (равно)
 */
const UCIS = ['e2e4', 'd7d5', 'e4d5', 'd8d5', 'b1c3', 'd5a5', 'd2d4', 'c7c6', 'g1f3', 'c8g4', 'c1d2', 'g4f3'];

function Probe({ fallback }: { fallback: string }) {
  const fen = useReviewFen(fallback);
  const material = useMaterial(fen);
  return (
    <div>
      <PlateMaterial color="w" material={material} />
      <PlateMaterial color="b" material={material} />
    </div>
  );
}

beforeEach(() => {
  setReviewAnalyzer(() => new Promise(() => {}));
  useReviewStore.getState().reset();
});
afterEach(() => {
  setReviewAnalyzer(null);
  useReviewStore.getState().reset();
});

describe('CHE-126: перевес и взятые фигуры на выбранном ходу разбора', () => {
  it('пересчитывает материал для 3 позиций одной партии (начало, взятие белых, взятие чёрных)', () => {
    const game = buildReviewGame('k-mat', UCIS, '0-1', 'resign');
    const finalFen = game.plies.at(-1)!.fenAfter;
    act(() => {
      useReviewStore.getState().prepare(game);
      useReviewStore.getState().openReview();
    });

    render(<Probe fallback={finalFen} />);

    // Позиция 1 (конец партии, ply=12): чёрные взяли пешку и коня (4), белые взяли пешку (1) → у чёрных +3.
    expect(screen.getByTestId('material-b')).toHaveAccessibleName('Взято: пешка, конь. Перевес +3');
    expect(screen.getByTestId('material-w')).toHaveAccessibleName('Взято: пешка');

    // Позиция 2 (ply=3, после 2. exd5): белые взяли пешку → у белых +1, у чёрных ничего.
    act(() => useReviewStore.getState().setPly(3));
    expect(screen.getByTestId('material-w')).toHaveAccessibleName('Взято: пешка. Перевес +1');
    expect(screen.queryByTestId('material-b')).toBeNull();

    // Позиция 3 (ply=0, начальная позиция): взятых фигур и перевеса нет ни у кого.
    act(() => useReviewStore.getState().setPly(0));
    expect(screen.queryByTestId('material-w')).toBeNull();
    expect(screen.queryByTestId('material-b')).toBeNull();
  });
});
