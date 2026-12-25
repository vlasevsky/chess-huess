import { unlockSecretMonster, useAlbumStore, type AlbumMonster } from '@/features/album/albumStore';
import { getSession } from '@/features/online/api';
import { useBrainStore } from './brainStore';
import { rehydrate } from './syncTabs';

/** Цена случайного секретного монстра в мозгах (CHE-212). */
export const MONSTER_PRICE = 100;

/**
 * Продаёт случайного ненайденного секретного монстра, только аккаунту (CHE-261).
 * `null` — нет аккаунта, не хватает мозгов или все уже в альбоме: мозги не списаны.
 */
export function buyMonster(): AlbumMonster | null {
  if (getSession().status !== 'account') return null;
  rehydrate(useBrainStore);
  rehydrate(useAlbumStore);
  if (useBrainStore.getState().balance < MONSTER_PRICE) return null;
  const monster = unlockSecretMonster();
  if (monster) useBrainStore.getState().spendBrains(MONSTER_PRICE);
  return monster;
}
