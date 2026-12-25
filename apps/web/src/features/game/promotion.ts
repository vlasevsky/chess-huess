import type { Promotion } from '@chess/chess-core';
import { useBoardStore, type PromotionRequest } from '@/components/board/game/boardStore';
import { useSettings } from '@/features/settings/settingsStore';

/**
 * Фигура для превращения пешки — общая для всех режимов (против ИИ, онлайн, свободная доска).
 * «Автоферзь» включён — сразу ферзь; иначе меню над клеткой. null — игрок отменил ход
 * (клик мимо меню или Esc): режим должен снять выделение и ничего не отправлять.
 */
export function choosePromotion(request: PromotionRequest): Promise<Promotion | null> {
  if (useSettings.getState().autoQueen) return Promise.resolve('q');
  return useBoardStore.getState().askPromotion(request);
}
