import type { PieceColor } from './boardState';

const FILES = 'abcdefgh';

/** Клетка на экране: столбец и строка 0–7 слева направо и сверху вниз с точки зрения orientation. */
export function squareToView(square: string, orientation: PieceColor): { col: number; row: number } {
  const file = FILES.indexOf(square.charAt(0));
  const rank = Number(square[1]) - 1;
  return orientation === 'w' ? { col: file, row: 7 - rank } : { col: 7 - file, row: rank };
}

/**
 * Клетка по точке на сетке доски. x, y — в клетках от левого верхнего угла окна (0–8).
 * null — мимо доски.
 */
export function viewToSquare(x: number, y: number, orientation: PieceColor): string | null {
  const col = Math.floor(x);
  const row = Math.floor(y);
  if (col < 0 || col > 7 || row < 0 || row > 7) return null;
  const file = orientation === 'w' ? col : 7 - col;
  const rank = orientation === 'w' ? 7 - row : row;
  return `${FILES.charAt(file)}${rank + 1}`;
}

/** Клетки в порядке отрисовки: сверху вниз, слева направо, с точки зрения orientation. */
export function boardSquares(orientation: PieceColor): string[] {
  const ranks = orientation === 'w' ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
  const files = orientation === 'w' ? FILES.split('') : FILES.split('').reverse();
  return ranks.flatMap((r) => files.map((f) => `${f}${r}`));
}

/** Светлая ли клетка: a1 тёмная, h1 светлая (белый ферзь d1 — на светлой, чёрный d8 — на тёмной). */
export const isLightSquare = (square: string) => (FILES.indexOf(square[0]!) + Number(square[1])) % 2 === 0;
