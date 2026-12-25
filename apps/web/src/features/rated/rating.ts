import type { SearchWindow } from '@chess/contract';

/** Правило из `GET /config`. Старый сервер его не отдаёт, а по неполному диапазон не посчитать: тогда `null`. */
export function usableWindow(w: SearchWindow | undefined): SearchWindow | null {
  return w && [w.start, w.step, w.everyMs, w.max].every(Number.isFinite) && w.everyMs > 0 ? w : null;
}

/** На сколько соперник может отличаться по рейтингу после такого ожидания: та же формула, что в подборе на сервере. */
export function windowAfter({ start, step, everyMs, max }: SearchWindow, elapsedMs: number): number {
  return Math.min(max, start + Math.floor(Math.max(0, elapsedMs) / everyMs) * step);
}

/** Рейтинги, среди которых сейчас ищем: «950–1150». Границы округлены до десятков, растут вместе с ожиданием. */
export function searchRange(rating: number, elapsedMs: number, rule: SearchWindow): string {
  const window = windowAfter(rule, elapsedMs);
  const tens = (n: number) => Math.max(0, Math.round(n / 10) * 10);
  return `${tens(rating - window)}–${tens(rating + window)}`;
}
