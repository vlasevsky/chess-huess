// Помощники тестов Game Review: партия и разбор без движка.
import type { Analysis, MoveClass } from '@chess/contract';
import { buildReviewGame, type ReviewGame } from './model';

/** Детский мат: 7 полуходов, белые ставят мат. */
export const SCHOLAR = ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7'];

export function scholarGame(): ReviewGame {
  return buildReviewGame('test-scholar', SCHOLAR, '1-0', 'checkmate');
}

export interface FakePly {
  cls: MoveClass;
  /** Оценка после хода, сантипешки со стороны белых. */
  cp: number;
  /** Лучший ход движка; по умолчанию — сыгранный. */
  best?: string;
}

/** Разбор с заданными классами и оценками (без Stockfish). */
export function fakeAnalysis(game: ReviewGame, plies: readonly FakePly[]): Analysis {
  let before = 30;
  return {
    gameId: game.key,
    engine: 'test',
    depth: 1,
    accuracy: { w: 0, b: 0 },
    createdAt: '2026-12-18T00:00:00Z',
    moves: game.plies.map((p, i) => {
      const f = plies[i] ?? { cls: 'good' as MoveClass, cp: before };
      const m = {
        ply: p.ply,
        evalBefore: { type: 'cp' as const, value: before },
        evalAfter: { type: 'cp' as const, value: f.cp },
        bestMove: f.best ?? p.uci,
        bestLine: [],
        classification: f.cls,
      };
      before = f.cp;
      return m;
    }),
  };
}

/** Детский мат с зевком чёрных 6… Nf6?? (лучше Qe7) и матом. */
export function scholarAnalysis(game: ReviewGame = scholarGame()): Analysis {
  return fakeAnalysis(game, [
    { cls: 'best', cp: 30 },
    { cls: 'best', cp: 30 },
    { cls: 'excellent', cp: 25 },
    { cls: 'good', cp: 40 },
    { cls: 'inaccuracy', cp: 60 },
    { cls: 'blunder', cp: 10000, best: 'd8e7' },
    { cls: 'best', cp: 10000 },
  ]);
}
