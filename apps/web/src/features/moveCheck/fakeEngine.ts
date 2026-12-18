// Подменный движок для тестов «Проверки хода»: оценки по FEN, без Stockfish.
import { START_FEN, type Engine, type EvaluateResult } from '@chess/chess-core';
import { vi } from 'vitest';

/** Лучший ход, который «советует» движок в начальной позиции. В UI его быть не должно. */
export const SECRET_BEST = { uci: 'g1f3', san: 'Nf3', reply: 'b8c6' } as const;

export function fakeEngine(evaluate?: Engine['evaluate']) {
  const dispose = vi.fn();
  const impl: Engine['evaluate'] =
    evaluate ??
    (async (fen) => {
      const r: EvaluateResult =
        fen === START_FEN
          ? { eval: { type: 'cp', value: 30 }, lines: [[SECRET_BEST.uci, SECRET_BEST.reply]] }
          : { eval: { type: 'cp', value: 10 }, lines: [['c7c5', SECRET_BEST.uci]] };
      return r;
    });
  const engine: Engine = { bestMove: vi.fn(), evaluate: vi.fn(impl), dispose };
  return engine;
}
