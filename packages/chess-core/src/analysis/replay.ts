// Разбор PGN в список полуходов (общий для analyzeGame и summarizeGame).
import type { Color, FEN, GameResult, SAN, UCI } from '@chess/contract';
import { Chess } from 'chess.js';
import { nextPly } from '../rules';

export interface ReplayedMove {
  ply: number;
  color: Color;
  san: SAN;
  uci: UCI;
  fenBefore: FEN;
  fenAfter: FEN;
  /** Сколько легальных ходов было в позиции до хода. */
  legalCount: number;
}

export interface Replay {
  initialFen: FEN;
  moves: ReplayedMove[];
  /** Из заголовка `[Result]`; если его нет — по мату/пату на доске, иначе `'*'`. */
  result: GameResult;
}

const RESULTS: readonly GameResult[] = ['1-0', '0-1', '1/2-1/2', '*'];

/** Разбирает PGN (chess.js). Неверный PGN — ошибка chess.js. */
export function replayPgn(pgn: string): Replay {
  const game = new Chess();
  game.loadPgn(pgn);
  const verbose = game.history({ verbose: true });
  const initialFen = verbose[0]?.before ?? game.fen();
  const probe = new Chess(initialFen);
  const moves: ReplayedMove[] = verbose.map((m) => {
    const legalCount = probe.moves().length;
    probe.move(m.san);
    return {
      ply: nextPly(m.before),
      color: m.color,
      san: m.san,
      uci: m.from + m.to + (m.promotion ?? ''),
      fenBefore: m.before,
      fenAfter: m.after,
      legalCount,
    };
  });
  const header = game.getHeaders()['Result'] as GameResult | undefined;
  let result: GameResult = header && RESULTS.includes(header) ? header : '*';
  if (result === '*') {
    if (game.isCheckmate()) result = game.turn() === 'w' ? '0-1' : '1-0';
    else if (game.isDraw()) result = '1/2-1/2';
  }
  return { initialFen, moves, result };
}
