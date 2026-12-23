import type { PlayerInfo } from '@chess/contract';

/** Как сервер расширяет допустимую разницу рейтингов: `app.rated.window` в server/src/main/resources/application.yml. */
const SEARCH_WINDOW = { start: 100, step: 25, everyMs: 5_000, max: 300 };

type Rated = Pick<PlayerInfo, 'rating' | 'ratingProvisional'>;

/** «1247», в калибровке «1247?». */
export const ratingText = (p: Rated): string => `${p.rating}${p.ratingProvisional ? '?' : ''}`;

/** Рейтинги, среди которых сейчас ищем: «950–1150». Границы округлены до десятков, растут вместе с ожиданием. */
export function searchRange(rating: number, elapsedMs: number): string {
  const { start, step, everyMs, max } = SEARCH_WINDOW;
  const window = Math.min(max, start + Math.floor(Math.max(0, elapsedMs) / everyMs) * step);
  const tens = (n: number) => Math.max(0, Math.round(n / 10) * 10);
  return `${tens(rating - window)}–${tens(rating + window)}`;
}
