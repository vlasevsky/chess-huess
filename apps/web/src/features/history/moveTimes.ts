/** Пределы контракта §3 «Время ходов и отмены»: вне их сервер отклонит всю партию. */
const MAX_MOVE_TIME_MS = 86_400_000;
const MAX_TAKEBACKS = 1000;

/** Сколько думали над ходом: целые мс, не больше суток. Перевод часов устройства назад даёт 0. */
export const moveTimeMs = (since: number, now: number): number =>
  Math.min(MAX_MOVE_TIME_MS, Math.max(0, Math.round(now - since)));

/** Время каждого из `plies` ходов: из хранилища может прийти что угодно. */
export const isMoveTimes = (v: unknown, plies: number): v is number[] =>
  Array.isArray(v) && v.length === plies && v.every((t) => Number.isInteger(t) && t >= 0 && t <= MAX_MOVE_TIME_MS);

/** Число отмен для сервера; undefined — неизвестно. */
export const takebacksOf = (v: unknown): number | undefined =>
  Number.isInteger(v) && (v as number) >= 0 ? Math.min(v as number, MAX_TAKEBACKS) : undefined;
