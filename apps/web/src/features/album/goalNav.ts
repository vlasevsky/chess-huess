import { useDailyBonusStore } from '@/features/daily/dailyStore';
import { useInventoryStore } from '@/features/inventory/inventoryStore';
import { useBrainStore } from '@/features/shop/brainStore';
import { useAlbumStore } from './albumStore';
import { goalPath } from './goals';

/** Пометки в `history.state`: они переживают перезагрузку и видны только своей записи истории. */
interface GoalMarks {
  /** На записи, откуда ушли: какую карточку показать, когда игрок вернётся. */
  albumCard?: number;
  /** На экране цели: предыдущая запись — альбом. */
  fromAlbum?: boolean;
}
const marks = (): GoalMarks => (window.history.state ?? {}) as GoalMarks;
const mark = (m: GoalMarks) => window.history.replaceState({ ...window.history.state, ...m }, '');

let leaving = false;

/** Из альбома на экран цели. Партию не начинает и ничего не сохраняет. */
export function openGoal(no: number, push: (path: string) => void): void {
  // Уходим на другой экран: закрываем и окна, из которых открыли альбом. Закрытые не трогаем: любая смена пишет сохранение.
  for (const store of [useAlbumStore, useInventoryStore, useDailyBonusStore]) if (store.getState().open) store.getState().setOpen(false);
  if (useBrainStore.getState().shopOpen) useBrainStore.getState().setShopOpen(false);
  if (window.location.pathname === goalPath(no)) return;
  mark({ albumCard: no });
  leaving = true;
  push(goalPath(no));
}

/**
 * Экран цели открыт. Возвращает функцию для ухода с него: вернулись «Назад» на запись, откуда пришли, —
 * открывает альбом на той же карточке. `popstate` не годится: роутер по нему снимает экран раньше нашего слушателя.
 */
export function watchGoal(no: number): () => void {
  if (leaving) {
    leaving = false;
    mark({ fromAlbum: true });
  }
  return () => {
    const { albumCard } = marks();
    if (albumCard && window.location.pathname !== goalPath(no)) useAlbumStore.getState().openAt(albumCard);
  };
}

/** Кнопка «В альбом». Экран открыли по прямой ссылке — альбом откроется на главной. */
export function backToAlbum(no: number, router: { back: () => void; replace: (path: string) => void }): void {
  if (marks().fromAlbum) {
    router.back();
    return;
  }
  useAlbumStore.getState().openAt(no);
  router.replace('/');
}
