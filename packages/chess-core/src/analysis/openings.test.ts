import { describe, expect, it } from 'vitest';
import { createGame } from '../rules';
import { OPENING_LINES, detectOpening, lookupOpening, openingTimeline } from './openings';

function fensOf(ucis: string[]): string[] {
  const g = createGame();
  return ucis.map((u) => {
    expect(g.move(u)).not.toBeNull();
    return g.fen();
  });
}

describe('Дебютная база ECO (CHE-95)', () => {
  it('все линии в OPENING_LINES состоят из легальных UCI-ходов', () => {
    for (const [eco, name, movesStr] of OPENING_LINES) {
      const g = createGame();
      for (const uci of movesStr.split(' ')) {
        expect(g.move(uci), `${eco} ${name}: нелегальный ход ${uci}`).not.toBeNull();
      }
    }
  });

  it('1.e4 e5 2.Кf3 Кc6 3.Сc4 — 5 книжных ходов и «Итальянская партия» (C50)', () => {
    const fens = fensOf(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4']);
    const res = detectOpening(fens);
    expect(res.bookPlies).toBe(5);
    expect(res.opening).toEqual({ eco: 'C50', name: 'Итальянская партия' });
  });

  it('распознаёт Русскую партию (C42) и Сицилианскую защиту (B20)', () => {
    const petroff = detectOpening(fensOf(['e2e4', 'e7e5', 'g1f3', 'g8f6']));
    expect(petroff.bookPlies).toBe(4);
    expect(petroff.opening).toEqual({ eco: 'C42', name: 'Русская партия' });

    const sicilian = detectOpening(fensOf(['e2e4', 'c7c5']));
    expect(sicilian.bookPlies).toBe(2);
    expect(sicilian.opening).toEqual({ eco: 'B20', name: 'Сицилианская защита' });
  });

  it('останавливает книжные ходы на первом выходе из книги, сохраняя название дебюта', () => {
    const fens = fensOf(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'h7h5']);
    const res = detectOpening(fens);
    expect(res.bookPlies).toBe(5);
    expect(res.opening).toEqual({ eco: 'C50', name: 'Итальянская партия' });
    expect(lookupOpening(fens[5]!)).toBeNull();
  });

  it('openingTimeline отслеживает эволюцию: Итальянская партия → Защита двух коней', () => {
    const fens = fensOf(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6']);
    const tl = openingTimeline(fens);
    expect(tl.chain).toEqual([
      { eco: 'C50', name: 'Итальянская партия' },
      { eco: 'C55', name: 'Защита двух коней' },
    ]);
    expect(tl.steps.get(5)).toEqual({
      ply: 5,
      opening: { eco: 'C50', name: 'Итальянская партия' },
      prev: null,
    });
    expect(tl.steps.get(6)).toEqual({
      ply: 6,
      opening: { eco: 'C55', name: 'Защита двух коней' },
      prev: { eco: 'C50', name: 'Итальянская партия' },
    });
    expect(tl.chainAtPly[4]).toEqual([{ eco: 'C50', name: 'Итальянская партия' }]);
    expect(tl.chainAtPly[5]).toEqual([
      { eco: 'C50', name: 'Итальянская партия' },
      { eco: 'C55', name: 'Защита двух коней' },
    ]);
  });

  it('openingTimeline отслеживает перестановку: Современная защита → Защита Пирца — Уфимцева', () => {
    const fens = fensOf(['e2e4', 'g7g6', 'd2d4', 'd7d6', 'b1c3', 'g8f6']);
    const tl = openingTimeline(fens);
    expect(tl.chain).toEqual([
      { eco: 'B06', name: 'Современная защита' },
      { eco: 'B07', name: 'Защита Пирца — Уфимцева' },
    ]);
    expect(tl.steps.get(6)?.prev?.name).toBe('Современная защита');
  });

  it('openingTimeline отслеживает переход: Ферзевый гамбит → Славянская защита', () => {
    const fens = fensOf(['d2d4', 'd7d5', 'c2c4', 'c7c6']);
    const tl = openingTimeline(fens);
    expect(tl.chain).toEqual([
      { eco: 'D06', name: 'Ферзевый гамбит' },
      { eco: 'D10', name: 'Славянская защита' },
    ]);
  });
});
