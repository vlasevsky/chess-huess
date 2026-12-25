import { AI_LEVEL_MONSTERS, AI_LEVELS, AVATAR_IDS, BRILLIANT_MONSTER, FRIEND_MONSTER, type AiLevel } from '@chess/contract';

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
  const level = AI_LEVELS.find((l) => AI_LEVEL_MONSTERS[l] === no);
  return level ? { kind: 'ai', level } : null;
}

export const GOAL_NUMBERS: readonly number[] = AVATAR_IDS.filter((no) => monsterGoal(no) !== null);

export const goalPath = (no: number): string => `/goal/${no}`;
