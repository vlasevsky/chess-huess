import { AI_LEVEL_NAMES, timeControlLabel, type SharedGameReview } from '@chess/contract';
import { SITE_NAME } from '@/features/about/brand';
import { reviewHeadline } from './model';

function movesCountLabel(plies: number, control: string): string {
  const n = Math.ceil(plies / 2);
  const m10 = n % 10;
  const m100 = n % 100;
  const word = m10 === 1 && m100 !== 11 ? 'ход' : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? 'хода' : 'ходов';
  return `${n} ${word} · ${control}`;
}

/** Превью публичной ссылки на разбор для мессенджеров (CHE-248). Работает на сервере Next без авторизации. */

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080/api/v1').replace(/\/$/, '');
const TIMEOUT_MS = 2500;

export async function fetchSharedReview(token: string): Promise<SharedGameReview | null> {
  if (!token || token.length > 32) return null;
  try {
    const res = await fetch(`${API_URL}/review/${encodeURIComponent(token)}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    return (await res.json()) as SharedGameReview;
  } catch {
    return null;
  }
}

export function sharedPlayerName(review: SharedGameReview, color: 'w' | 'b'): string {
  const player = color === 'w' ? review.white : review.black;
  if (player?.displayName) return player.displayName;
  if (review.mode === 'vs_ai' && review.aiLevel) return AI_LEVEL_NAMES[review.aiLevel];
  return color === 'w' ? 'Белые' : 'Чёрные';
}

/** Русские заголовок и описание ссылки на разбор (OpenGraph / мессенджеры, CHE-248). */
export function sharedReviewTexts(review: SharedGameReview | null): { title: string; description: string } {
  if (!review) {
    return {
      title: `Разбор партии — ${SITE_NAME}`,
      description: 'Откройте ссылку, чтобы посмотреть разбор шахматной партии на ChessBerry.',
    };
  }
  const white = sharedPlayerName(review, 'w');
  const black = sharedPlayerName(review, 'b');
  const headline = reviewHeadline(review.result, review.endReason, null);
  const control = review.timeControl ? timeControlLabel(review.timeControl) : 'Без лимита';
  const meta = movesCountLabel(review.moves.length, control);
  const lead = headline.reason ? `${headline.lead} (${headline.reason})` : headline.lead;
  return {
    title: `Разбор партии: ${white} — ${black}`,
    description: `${lead} · ${meta} · Смотреть разбор на ${SITE_NAME}`,
  };
}
