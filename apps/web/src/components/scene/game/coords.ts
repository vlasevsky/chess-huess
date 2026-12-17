/** 1 единица = 1 клетка (контракт §6). Белые стоят у +Z, a-вертикаль слева (−X). */
export const SQUARE_SIZE = 1;
/** Высота верхней грани клеток: на неё ставятся фигуры. */
export const BOARD_TOP = 0.06;

/** Высота основания перетаскиваемой фигуры над доской. */
export const DRAG_LIFT = 0.55;

const FILES = 'abcdefgh';

/** Клетка по точке на доске (мировые X/Z). null — мимо доски. */
export function worldToSquare(x: number, z: number): string | null {
  const file = Math.floor(x / SQUARE_SIZE + 4);
  const rank = Math.floor(4 - z / SQUARE_SIZE);
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return `${FILES.charAt(file)}${rank + 1}`;
}

export function squareToWorld(square: string): [x: number, z: number] {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  return [(file - 3.5) * SQUARE_SIZE, (3.5 - rank) * SQUARE_SIZE];
}
