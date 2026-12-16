import type { Promotion } from '@chess/chess-core';
import { useSceneStore, type PromotionRequest } from '@/components/scene/game/sceneStore';
import { useSettings } from '@/features/settings/settingsStore';

/**
 * Фигура для превращения пешки — общая для всех режимов (против ИИ, вдвоём, онлайн).
 * «Автоферзь» включён — сразу ферзь; иначе меню над клеткой. null — игрок отменил ход
 * (клик мимо меню или Esc): режим должен снять выделение и ничего не отправлять.
 */
export function choosePromotion(request: PromotionRequest): Promise<Promotion | null> {
  if (useSettings.getState().autoQueen) return Promise.resolve('q');
  return useSceneStore.getState().askPromotion(request);
}
