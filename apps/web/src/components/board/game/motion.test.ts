import { describe, expect, it } from 'vitest';
import { captureDelayMs, moveDurationMs, MOVE_MAX_MS, MOVE_MIN_MS } from './motion';
import { boardSquares, squareToView, viewToSquare } from './coords';

describe('motion', () => {
  it('длинный ход дольше короткого, всё в пределах 160–240 мс', () => {
    expect(moveDurationMs('a1', 'h8')).toBeGreaterThan(moveDurationMs('e2', 'e4'));
    for (const [f, t] of [['a1', 'h8'], ['e2', 'e3'], ['g1', 'f3']] as const) {
      expect(moveDurationMs(f, t)).toBeGreaterThanOrEqual(MOVE_MIN_MS);
      expect(moveDurationMs(f, t)).toBeLessThanOrEqual(MOVE_MAX_MS);
    }
  });

  it('взятая фигура исчезает сразу после дропа и ближе к концу перелёта иначе', () => {
    expect(captureDelayMs('d1', 'd7', true)).toBe(0);
    expect(captureDelayMs('d1', 'd7', false)).toBeGreaterThan(0);
    expect(captureDelayMs('d1', 'd7', false)).toBeLessThan(moveDurationMs('d1', 'd7'));
  });
});

describe('coords', () => {
  it('за белых a8 слева сверху, за чёрных — h1', () => {
    expect(boardSquares('w')[0]).toBe('a8');
    expect(boardSquares('w').at(-1)).toBe('h1');
    expect(boardSquares('b')[0]).toBe('h1');
    expect(boardSquares('b').at(-1)).toBe('a8');
  });

  it('viewToSquare обратна squareToView при любой ориентации', () => {
    for (const o of ['w', 'b'] as const)
      for (const sq of ['a1', 'h8', 'e4', 'd5']) {
        const { col, row } = squareToView(sq, o);
        expect(viewToSquare(col + 0.3, row + 0.7, o)).toBe(sq);
      }
    expect(viewToSquare(8.2, 0, 'w')).toBeNull();
    expect(viewToSquare(3, -0.1, 'b')).toBeNull();
  });
});
