/** Тайминги анимации фигур на 2D-доске. Чистые функции — покрыты тестами. */

/** Расстояние между клетками в клетках (по прямой). */
export function squareDistance(from: string, to: string): number {
  const dx = from.charCodeAt(0) - to.charCodeAt(0);
  const dy = Number(from[1]) - Number(to[1]);
  return Math.hypot(dx, dy);
}

/** Самый короткий и самый длинный перелёт фигуры, мс (agents/frontend.md: 0.2–0.45 с; блиц — ближе к нижней границе). */
export const MOVE_MIN_MS = 160;
export const MOVE_MAX_MS = 240;

/** Длительность перелёта: длинные ходы чуть дольше, но не затянуто. */
export function moveDurationMs(from: string, to: string): number {
  return Math.round(Math.min(MOVE_MAX_MS, MOVE_MIN_MS + 9 * squareDistance(from, to)));
}

/** Посадка брошенной мышью фигуры на клетку: от точки отпускания до центра клетки. */
export const DROP_SETTLE_MS = 110;

/** Взятая фигура тает к моменту, когда атакующий долетает до клетки. */
export function captureDelayMs(from: string, to: string, dropped: boolean): number {
  return dropped ? 0 : Math.round(moveDurationMs(from, to) * 0.55);
}
export const CAPTURE_FADE_MS = 180;
