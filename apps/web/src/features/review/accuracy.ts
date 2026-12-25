import type { SideSummary } from '@chess/chess-core';

/** Почему нет ни точности, ни разбора (CHE-287). Правило — `canReview` в model.ts: со второго хода партии. */
export const SHORT_GAME = 'Партия короткая: точность и разбор есть со второго хода.';

/** Почему у стороны вместо точности «—» (CHE-250); null — точность есть, в том числе измеренный 0%. */
export function noAccuracyReason({ accuracy, classCounts }: Pick<SideSummary, 'accuracy' | 'classCounts'>): string | null {
  if (accuracy !== null) return null;
  if (classCounts.book && classCounts.forced) return 'Все ходы книжные или вынужденные';
  if (classCounts.book) return 'Все ходы книжные';
  return classCounts.forced ? 'Все ходы вынужденные' : 'Нет ходов';
}
