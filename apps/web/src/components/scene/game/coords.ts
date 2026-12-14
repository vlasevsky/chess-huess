/** 1 единица = 1 клетка (контракт §6). Белые стоят у +Z, a-вертикаль слева (−X). */
export const SQUARE_SIZE = 1;
/** Высота верхней грани клеток: на неё ставятся фигуры. */
export const BOARD_TOP = 0.06;

export function squareToWorld(square: string): [x: number, z: number] {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  return [(file - 3.5) * SQUARE_SIZE, (3.5 - rank) * SQUARE_SIZE];
}
