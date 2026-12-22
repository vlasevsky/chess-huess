import { describe, expect, it } from 'vitest';
import { arrivalMs, CAPTURE_FADE_MS, captureDelayMs, CHECK_PULSE_MS, DROP_SETTLE_MS, DUST_MS, LAND_MS, MATE_FADE_MS, MATE_FLASH_MS, moveDurationMs, MOVE_MAX_MS, MOVE_MIN_MS, QUAKE_MS, SPARK_MS } from './motion';
import { boardSquares, isLightSquare, squareToView, viewToSquare } from './coords';

describe('motion', () => {
  it('длинный ход дольше короткого, всё в пределах 160–240 мс', () => {
    expect(moveDurationMs('a1', 'h8')).toBeGreaterThan(moveDurationMs('e2', 'e4'));
    for (const [f, t] of [['a1', 'h8'], ['e2', 'e3'], ['g1', 'f3']] as const) {
      expect(moveDurationMs(f, t)).toBeGreaterThanOrEqual(MOVE_MIN_MS);
      expect(moveDurationMs(f, t)).toBeLessThanOrEqual(MOVE_MAX_MS);
    }
  });

  it('взятая фигура исчезает не позже приземления бьющей (CHE-83)', () => {
    expect(captureDelayMs('d1', 'd7', true)).toBe(0);
    expect(captureDelayMs('d1', 'd7', true) + CAPTURE_FADE_MS).toBeLessThanOrEqual(arrivalMs('d1', 'd7', true));
    for (const [f, t] of [['e2', 'e3'], ['d1', 'd7'], ['a1', 'h8']] as const) {
      expect(captureDelayMs(f, t, false)).toBeGreaterThan(0);
      expect(captureDelayMs(f, t, false) + CAPTURE_FADE_MS).toBeLessThanOrEqual(arrivalMs(f, t, false));
    }
  });
});

describe('VFX (CHE-39)', () => {
  it('эффекты стартуют в момент прихода фигуры и укладываются в 0.2–0.45 с', () => {
    expect(arrivalMs('d1', 'd7', true)).toBe(DROP_SETTLE_MS);
    expect(arrivalMs('d1', 'd7', false)).toBe(moveDurationMs('d1', 'd7'));
    for (const ms of [LAND_MS, DUST_MS, SPARK_MS, QUAKE_MS, CHECK_PULSE_MS, MATE_FLASH_MS, MATE_FADE_MS]) {
      expect(ms).toBeGreaterThanOrEqual(200);
      expect(ms).toBeLessThanOrEqual(450);
    }
  });
});

describe('coords', () => {
  it('за белых a8 слева сверху, за чёрных — h1', () => {
    expect(boardSquares('w')[0]).toBe('a8');
    expect(boardSquares('w').at(-1)).toBe('h1');
    expect(boardSquares('b')[0]).toBe('h1');
    expect(boardSquares('b').at(-1)).toBe('a8');
  });

  it('a1 тёмная, ферзи на клетках своего цвета, соседние клетки разного цвета', () => {
    for (const sq of ['a1', 'h8', 'd8', 'e1']) expect(isLightSquare(sq), sq).toBe(false);
    for (const sq of ['h1', 'a8', 'd1', 'e8']) expect(isLightSquare(sq), sq).toBe(true);
    // За любую сторону левая верхняя клетка светлая, правая нижняя тоже (h1 или a8).
    for (const o of ['w', 'b'] as const)
      boardSquares(o).forEach((sq, i) => expect(isLightSquare(sq), sq).toBe((Math.floor(i / 8) + (i % 8)) % 2 === 0));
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
