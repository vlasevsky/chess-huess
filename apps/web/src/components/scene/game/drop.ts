/**
 * Отметка «ход брошен мышью»: фигура уже стоит над целью, поэтому сцена
 * не повторяет перелёт от исходной клетки и бьёт жертву сразу.
 * Отдельный модуль, чтобы sceneStore и dragStore не импортировали друг друга.
 */
const DROP_TTL_MS = 1000;

let dropped: { from: string; to: string; at: number } | null = null;

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function markDropped(from: string, to: string) {
  dropped = { from, to, at: now() };
}

export function clearDropped() {
  dropped = null;
}

/** Ход from→to только что «бросили»: перелёт не нужен. */
export function wasDropped(from: string, to: string): boolean {
  return dropped !== null && dropped.from === from && dropped.to === to && now() - dropped.at < DROP_TTL_MS;
}

/**
 * Ход from→to бросили мышью и он ещё не сыгран (например, ждёт выбора фигуры превращения).
 * Без срока годности: отметку снимает следующее нажатие или отмена превращения.
 */
export function isDropPending(from: string, to: string): boolean {
  return dropped !== null && dropped.from === from && dropped.to === to;
}
