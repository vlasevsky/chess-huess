import type { ChessGame } from '@chess/chess-core';
import type { Color } from '@chess/contract';

/**
 * Предходы (CHE-62): свой ход, запланированный во время хода соперника или ИИ.
 * Чистая логика без React и сторов: цели по геометрии фигуры, клик-клик постановка
 * и проверка правилами, когда очередь дошла до игрока.
 */

/** Запланированный ход: откуда и куда. Превращение всегда в ферзя. */
export type Premove = readonly [from: string, to: string];

/** Выбор фигуры для предхода (как обычный ввод, но цели — по геометрии). */
export interface PremoveInput {
  selected: string | null;
  targets: string[];
}

const FILES = 'abcdefgh';
type Piece = { color: Color; kind: string };

function parseBoard(fen: string): Map<string, Piece> {
  const board = new Map<string, Piece>();
  const rows = (fen.split(' ')[0] ?? '').split('/');
  rows.forEach((row, i) => {
    const rank = 8 - i;
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) {
        file += Number(ch);
        continue;
      }
      const color: Color = ch === ch.toUpperCase() ? 'w' : 'b';
      board.set(`${FILES[file]}${rank}`, { color, kind: ch.toLowerCase() });
      file += 1;
    }
  });
  return board;
}

const at = (f: number, r: number) => (f >= 0 && f < 8 && r >= 1 && r <= 8 ? `${FILES[f]}${r}` : null);

const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]] as const;
const KING = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const;
const ROOK = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
const BISHOP = [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const;

/**
 * Клетки, куда фигура `color` с клетки `square` может пойти по геометрии — без учёта помех,
 * шахов и своих фигур на пути (к моменту исполнения позиция сменится). Как на Chess.com и Lichess:
 * пешка «бьёт» по диагонали и в пустую клетку, рокировка — пока есть право в FEN.
 * Чужая фигура или пустая клетка — пустой список.
 */
export function premoveTargets(fen: string, square: string, color: Color): string[] {
  const board = parseBoard(fen);
  const piece = board.get(square);
  if (!piece || piece.color !== color) return [];
  const f = FILES.indexOf(square[0]!);
  const r = Number(square[1]);
  const out: (string | null)[] = [];
  const jumps = (deltas: readonly (readonly [number, number])[]) => {
    for (const [df, dr] of deltas) out.push(at(f + df, r + dr));
  };
  const rays = (deltas: readonly (readonly [number, number])[]) => {
    for (const [df, dr] of deltas) for (let k = 1; k < 8; k++) out.push(at(f + df * k, r + dr * k));
  };

  switch (piece.kind) {
    case 'p': {
      const dir = color === 'w' ? 1 : -1;
      out.push(at(f, r + dir), at(f - 1, r + dir), at(f + 1, r + dir));
      if (r === (color === 'w' ? 2 : 7)) out.push(at(f, r + 2 * dir));
      break;
    }
    case 'n':
      jumps(KNIGHT);
      break;
    case 'b':
      rays(BISHOP);
      break;
    case 'r':
      rays(ROOK);
      break;
    case 'q':
      rays(ROOK);
      rays(BISHOP);
      break;
    case 'k': {
      jumps(KING);
      const rights = fen.split(' ')[2] ?? '-';
      const home = color === 'w' ? 'e1' : 'e8';
      const rank = color === 'w' ? 1 : 8;
      if (square === home) {
        if (rights.includes(color === 'w' ? 'K' : 'k')) out.push(`g${rank}`);
        if (rights.includes(color === 'w' ? 'Q' : 'q')) out.push(`c${rank}`);
      }
      break;
    }
  }
  return [...new Set(out.filter((s): s is string => s !== null && s !== square))];
}

export interface PremoveClick {
  input: PremoveInput;
  premove: Premove | null;
}

export const NO_PREMOVE_INPUT: PremoveInput = { selected: null, targets: [] };

/**
 * Клик по клетке во время чужого хода (клик-клик и drag-and-drop идут сюда же).
 * Цель выбранной фигуры — новый предход (перезаписывает прежний). Своя фигура — выбор.
 * Повторный клик по выбранной — снять выбор. Клик мимо (пусто, чужая фигура, не цель) — отмена всего.
 */
export function clickPremove(fen: string, color: Color, input: PremoveInput, premove: Premove | null, square: string): PremoveClick {
  if (input.selected && input.targets.includes(square)) {
    return { input: NO_PREMOVE_INPUT, premove: [input.selected, square] };
  }
  if (square === input.selected) return { input: NO_PREMOVE_INPUT, premove };
  const targets = premoveTargets(fen, square, color);
  if (targets.length > 0) return { input: { selected: square, targets }, premove };
  return { input: NO_PREMOVE_INPUT, premove: null };
}

/**
 * UCI предхода в текущей позиции (очередь игрока) или null, если он стал нелегальным.
 * Пешка на последней горизонтали превращается в ферзя.
 */
export function resolvePremove(game: ChessGame, premove: Premove): string | null {
  const [from, to] = premove;
  const options = game.legalMoves(from).filter((m) => m.to === to);
  if (options.length === 0) return null;
  return (options.find((m) => m.promotion === 'q') ?? options[0]!).uci;
}
