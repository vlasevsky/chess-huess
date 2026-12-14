/**
 * Расстановка фигур для 3D-сцены и применение хода по UCI.
 *
 * Это НЕ правила шахмат: легальность ходов не проверяется. Модуль только
 * переставляет фигуры, чтобы сцена могла анимировать уже известный ход
 * (из демо-партии, а позже — из `chess-core` или с сервера).
 */
export type PieceColor = 'w' | 'b';
export type PieceKind = 'k' | 'q' | 'r' | 'b' | 'n' | 'p';

export interface BoardPiece {
  /** Стабильный id, чтобы React не пересоздавал фигуру при ходе. */
  id: string;
  color: PieceColor;
  kind: PieceKind;
  square: string;
}

export interface AppliedMove {
  pieces: BoardPiece[];
  /** id фигур, которые сдвинулись (при рокировке — две). */
  moved: string[];
  captured: BoardPiece | null;
}

const BACK_RANK: PieceKind[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
const FILES = 'abcdefgh';

export function initialPieces(generation = 0): BoardPiece[] {
  const pieces: BoardPiece[] = [];
  BACK_RANK.forEach((kind, i) => {
    const file = FILES[i];
    pieces.push(
      { id: `w-${kind}-${file}-${generation}`, color: 'w', kind, square: `${file}1` },
      { id: `w-p-${file}-${generation}`, color: 'w', kind: 'p', square: `${file}2` },
      { id: `b-p-${file}-${generation}`, color: 'b', kind: 'p', square: `${file}7` },
      { id: `b-${kind}-${file}-${generation}`, color: 'b', kind, square: `${file}8` },
    );
  });
  return pieces;
}

function fileOf(square: string): number {
  return FILES.indexOf(square.charAt(0));
}

export function applyUci(pieces: BoardPiece[], uci: string): AppliedMove {
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const promo = uci[4] as PieceKind | undefined;
  const mover = pieces.find((p) => p.square === from);
  if (!mover) throw new Error(`Нет фигуры на ${from} (ход ${uci})`);

  let captured = pieces.find((p) => p.square === to) ?? null;
  // Взятие на проходе: пешка уходит по диагонали на пустую клетку.
  if (!captured && mover.kind === 'p' && from[0] !== to[0]) {
    captured = pieces.find((p) => p.square === `${to[0]}${from[1]}`) ?? null;
  }

  const moved = [mover.id];
  let next = pieces
    .filter((p) => p !== captured)
    .map((p) => (p === mover ? { ...p, square: to, kind: promo ?? p.kind } : p));

  // Рокировка: король идёт на две вертикали, ладья перепрыгивает через него.
  if (mover.kind === 'k' && Math.abs(fileOf(to) - fileOf(from)) === 2) {
    const rank = from[1];
    const kingSide = fileOf(to) > fileOf(from);
    const rookFrom = `${kingSide ? 'h' : 'a'}${rank}`;
    const rookTo = `${kingSide ? 'f' : 'd'}${rank}`;
    const rook = next.find((p) => p.square === rookFrom);
    if (rook) {
      moved.push(rook.id);
      next = next.map((p) => (p === rook ? { ...p, square: rookTo } : p));
    }
  }

  return { pieces: next, moved, captured };
}
