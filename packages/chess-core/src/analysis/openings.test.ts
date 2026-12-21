import { describe, expect, it } from 'vitest';
import { createGame } from '../rules';
import { detectOpening, lookupOpening } from './openings';

function fensOf(ucis: string[]): string[] {
  const g = createGame();
  return ucis.map((u) => {
    expect(g.move(u)).not.toBeNull();
    return g.fen();
  });
}

describe('Дебютная база ECO (CHE-95)', () => {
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
});
