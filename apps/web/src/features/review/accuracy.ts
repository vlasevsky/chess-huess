import type { SideSummary } from '@chess/chess-core';
import type { Color } from '@chess/contract';
import { formatAccuracy } from './parts';
import type { ReviewState } from './reviewStore';

/** Почему у стороны вместо точности «—» (CHE-250); null — точность есть, в том числе измеренный 0%. */
export function noAccuracyReason({ accuracy, classCounts }: Pick<SideSummary, 'accuracy' | 'classCounts'>): string | null {
  if (accuracy !== null) return null;
  if (classCounts.book && classCounts.forced) return 'Все ходы книжные или вынужденные';
  if (classCounts.book) return 'Все ходы книжные';
  return classCounts.forced ? 'Все ходы вынужденные' : 'Нет ходов';
}

/** Точность стороны на экране итога: «87%», «—» с причиной или null — ещё считаем. */
export function accuracyView({ game, status, summary }: Pick<ReviewState, 'game' | 'status' | 'summary'>, color: Color): { value: string | null; reason: string | null } {
  if (!game) return { value: '—', reason: 'Слишком мало ходов' };
  if (status === 'error') return { value: '—', reason: 'Не удалось посчитать' };
  const side = summary?.[color];
  if (!side) return { value: null, reason: null };
  return { value: side.accuracy === null ? '—' : `${formatAccuracy(side.accuracy)}%`, reason: noAccuracyReason(side) };
}
