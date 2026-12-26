import type { ChessGame, LegalMove, PieceInfo, Promotion } from '@chess/chess-core';
import type { Color } from '@chess/contract';

export interface InputState {
  selected: string | null;
  targets: string[];
}

/**
 * Почему хода не будет (CHE-282). Попытка хода: `square` — фигура так не ходит, `check` — король остался бы
 * под шахом, `exposed` — попал бы под него. Нажатие на фигуру: `theirs` — чужая, `wait` — очередь соперника,
 * `stuck` — ходов нет, `helpless` — не спасает от шаха, `pinned` — прикрывает короля.
 */
export type Refusal =
  | { reason: 'square' | 'check' | 'exposed' | 'theirs' | 'wait' }
  | { reason: 'stuck' | 'helpless' | 'pinned'; square: string; kind: PieceInfo['kind'] };

export type ClickResult =
  | { kind: 'reject'; refusal: Refusal; input: InputState }
  | { kind: 'select'; input: InputState }
  | { kind: 'clear'; input: InputState }
  | { kind: 'move'; uci: string; input: InputState }
  | { kind: 'promote'; from: string; to: string; input: InputState };

export const EMPTY_INPUT: InputState = { selected: null, targets: [] };

/**
 * Клик-клик ввод хода. Чистая функция: правила берутся из chess-core,
 * своей фигурой можно ходить только в свою очередь. Недопустимый ход выбор не снимает (CHE-282).
 * `drop` — фигуру бросили на клетку: это всегда попытка хода, а не выбор другой фигуры.
 */
export function clickSquare(game: ChessGame, myColor: Color | null, input: InputState, square: string, drop = false): ClickResult {
  if (!myColor || game.status().over) return { kind: 'clear', input: EMPTY_INPUT };
  const piece = game.pieceAt(square);
  if (game.turn() !== myColor) {
    return piece ? { kind: 'reject', refusal: { reason: 'wait' }, input: EMPTY_INPUT } : { kind: 'clear', input: EMPTY_INPUT };
  }
  if (input.selected && input.targets.includes(square)) {
    const options = game.legalMoves(input.selected).filter((m) => m.to === square);
    if (options.length > 1) {
      return { kind: 'promote', from: input.selected, to: square, input };
    }
    return { kind: 'move', uci: options[0]!.uci, input: EMPTY_INPUT };
  }
  if (square === input.selected) {
    return { kind: 'clear', input: EMPTY_INPUT };
  }
  const moves: LegalMove[] = drop ? [] : game.legalMoves(square);
  if (moves.length > 0) {
    return { kind: 'select', input: { selected: square, targets: [...new Set(moves.map((m) => m.to))] } };
  }
  const refusal = refusalOf(game, myColor, input.selected, square, piece, drop);
  return refusal ? { kind: 'reject', refusal, input } : { kind: 'clear', input: EMPTY_INPUT };
}

function refusalOf(game: ChessGame, myColor: Color, selected: string | null, square: string, piece: PieceInfo | null, drop: boolean): Refusal | null {
  const inCheck = game.status().inCheck;
  // Своя фигура без ходов: объясняем её, а не выбранную.
  if (piece?.color === myColor && !drop) {
    const reason = piece.kind === 'k' || !game.exposesKing(square) ? 'stuck' : inCheck ? 'helpless' : 'pinned';
    return { reason, square, kind: piece.kind };
  }
  if (selected) {
    if (!game.exposesKing(selected, square)) return { reason: 'square' };
    return { reason: inCheck ? 'check' : 'exposed' };
  }
  return piece ? { reason: 'theirs' } : null;
}

export const PROMOTIONS: readonly Promotion[] = ['q', 'r', 'b', 'n'];
