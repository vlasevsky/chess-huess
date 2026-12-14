import { describe, expect, it } from 'vitest';
import { angleDelta, arcHeight, easeInOutCubic, easeOutBack, impactDelay, moveDuration } from './motion';
import { squareToWorld } from './coords';

describe('motion', () => {
  it('клетки в мировых координатах: a1 слева у белых, h8 справа у чёрных', () => {
    expect(squareToWorld('a1')).toEqual([-3.5, 3.5]);
    expect(squareToWorld('h8')).toEqual([3.5, -3.5]);
  });

  it('длинный ход дольше короткого, но не дольше 1.15 с', () => {
    expect(moveDuration('a1', 'h8')).toBeGreaterThan(moveDuration('e2', 'e4'));
    expect(moveDuration('a1', 'h8')).toBeLessThanOrEqual(1.15);
  });

  it('конь прыгает выше остальных', () => {
    expect(arcHeight('n', 2.2)).toBeGreaterThan(arcHeight('q', 7) * 2);
  });

  it('удар по жертве — ближе к концу хода атакующего', () => {
    expect(impactDelay('d1', 'd7')).toBeGreaterThan(moveDuration('d1', 'd7') * 0.8);
  });

  it('кривые начинаются в 0 и приходят в 1', () => {
    for (const f of [easeInOutCubic, (t: number) => easeOutBack(t)]) {
      expect(f(0)).toBeCloseTo(0);
      expect(f(1)).toBeCloseTo(1);
    }
  });

  it('поворот идёт кратчайшим путём', () => {
    expect(angleDelta(3, -3)).toBeCloseTo(2 * Math.PI - 6);
    expect(Math.abs(angleDelta(0.1, 0.1 + 2 * Math.PI))).toBeLessThan(1e-9);
  });
});
