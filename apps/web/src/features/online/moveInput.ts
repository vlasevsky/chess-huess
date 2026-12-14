import type { ChessGame, LegalMove, Promotion } from '@chess/chess-core';
import type { Color } from '@chess/contract';

export interface InputState {
  selected: string | null;
  targets: string[];
}

export type ClickResult =
  | { kind: 'select'; input: InputState }
  | { kind: 'clear'; input: InputState }
  | { kind: 'move'; uci: string; input: InputState }
  | { kind: 'promote'; from: string; to: string; input: InputState };

export const EMPTY_INPUT: InputState = { selected: null, targets: [] };

/**
 * Клик-клик ввод хода. Чистая функция: правила берутся из chess-core,
 * своей фигурой можно ходить только в свою очередь.
 */
export function clickSquare(game: ChessGame, myColor: Color | null, input: InputState, square: string): ClickResult {
  if (!myColor || game.turn() !== myColor || game.status().over) {
    return { kind: 'clear', input: EMPTY_INPUT };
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
  const moves: LegalMove[] = game.legalMoves(square);
  if (moves.length > 0) {
    return { kind: 'select', input: { selected: square, targets: [...new Set(moves.map((m) => m.to))] } };
  }
  return { kind: 'clear', input: EMPTY_INPUT };
}

export const PROMOTIONS: readonly Promotion[] = ['q', 'r', 'b', 'n'];
