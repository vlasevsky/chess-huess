// Правило жертвы для «Блестящего» (CHE-41, Q4 b и e).
import type { Color, FEN, UCI } from '@chess/contract';
import { Chess } from 'chess.js';
import { PIECE_VALUES, type CapturedPiece } from '../material';

/** Сколько полуходов главной линии движка после хода смотреть. */
export const SACRIFICE_LINE_PLIES = 6;
/** На сколько должен упасть материальный баланс ходящего (пешки). */
export const SACRIFICE_MIN_DROP = 2;

interface Tally {
  /** Все фигуры без короля, в пешках. */
  total: number;
  /** Без пешек. */
  pieces: number;
}

function tally(fen: FEN): Record<Color, Tally> {
  const t: Record<Color, Tally> = { w: { total: 0, pieces: 0 }, b: { total: 0, pieces: 0 } };
  for (const ch of fen.split(' ')[0] ?? '') {
    const kind = ch.toLowerCase() as CapturedPiece;
    const v = PIECE_VALUES[kind];
    if (v === undefined) continue;
    const side = t[ch === kind ? 'b' : 'w'];
    side.total += v;
    if (kind !== 'p') side.pieces += v;
  }
  return t;
}

/**
 * Реальная жертва: сыграть `move`, затем до `SACRIFICE_LINE_PLIES` полуходов главной линии
 * движка `lineAfter` (из позиции после хода). Жертва, если к концу линии материальный баланс
 * ходящего (свой материал минус чужой, 1/3/3/5/9) упал не меньше чем на `SACRIFICE_MIN_DROP`
 * и ходящий отдал хотя бы лёгкую фигуру (потеря только пешек не в счёт).
 * Баланс, а не только свой материал, — чтобы размен и взятие обратно жертвой не считались.
 */
export function isSacrifice(fenBefore: FEN, move: UCI, lineAfter: readonly UCI[]): boolean {
  const chess = new Chess(fenBefore);
  const mover: Color = chess.turn();
  const opp: Color = mover === 'w' ? 'b' : 'w';
  const start = tally(fenBefore);
  for (const uci of [move, ...lineAfter.slice(0, SACRIFICE_LINE_PLIES)]) {
    try {
      chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    } catch {
      break;
    }
  }
  const end = tally(chess.fen());
  const drop = start[mover].total - start[opp].total - (end[mover].total - end[opp].total);
  const piecesLost = start[mover].pieces - end[mover].pieces;
  return drop >= SACRIFICE_MIN_DROP && piecesLost >= PIECE_VALUES.n;
}
