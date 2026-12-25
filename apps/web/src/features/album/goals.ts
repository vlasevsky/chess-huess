import type { AiLevel } from '@chess/contract';
import { AI_LEVEL_MONSTER, ALBUM, BRILLIANT_MONSTER, FRIEND_MONSTER, useAlbumStore } from './albumStore';

/**
 * «Сыграть» на карточке закрытого монстра (CHE-297). Вариант включает `NEXT_PUBLIC_ALBUM_PLAY=1` при сборке;
 * по умолчанию переменной нет, и альбом работает как раньше (docs/deploy.md).
 */
export const isAlbumPlay = (): boolean => process.env.NEXT_PUBLIC_ALBUM_PLAY === '1';

/** Какая партия может открыть монстра. */
export type MonsterGoal = { kind: 'ai'; level: AiLevel } | { kind: 'friend' } | { kind: 'brilliant' };

/** Цель по номеру монстра. `null` — партией его не открыть: секретный, стартовый или чужой номер. */
export function monsterGoal(no: number): MonsterGoal | null {
  if (no === FRIEND_MONSTER) return { kind: 'friend' };
  if (no === BRILLIANT_MONSTER) return { kind: 'brilliant' };
  const level = Object.entries(AI_LEVEL_MONSTER).find(([, monster]) => monster === no)?.[0];
  return level ? { kind: 'ai', level: Number(level) as AiLevel } : null;
}

export const GOAL_NUMBERS: readonly number[] = ALBUM.map((m) => m.no).filter((no) => monsterGoal(no) !== null);

export const goalPath = (no: number): string => `/goal/${no}`;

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
  useAlbumStore.getState().setOpen(false);
  if (window.location.pathname === goalPath(no)) return;
  mark({ albumCard: no });
  leaving = true;
  push(goalPath(no));
}

/** Экран цели открыт: «Назад» браузера вернёт в альбом к той же карточке. Возвращает отписку. */
export function watchGoalBack(): () => void {
  if (leaving) {
    leaving = false;
    mark({ fromAlbum: true });
  }
  const onPop = (e: PopStateEvent) => {
    const card = (e.state as GoalMarks | null)?.albumCard;
    if (card) useAlbumStore.getState().openAt(card);
  };
  window.addEventListener('popstate', onPop);
  return () => window.removeEventListener('popstate', onPop);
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
