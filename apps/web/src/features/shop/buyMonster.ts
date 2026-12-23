import { unlockSecretMonster, type AlbumMonster } from '@/features/album/albumStore';
import { useBrainStore } from './brainStore';

/** Цена случайного секретного монстра в мозгах (CHE-212). */
export const MONSTER_PRICE = 100;

/** Продаёт случайного ненайденного секретного монстра. `null` — не хватает мозгов или все уже в альбоме: мозги не списаны. */
export function buyMonster(): AlbumMonster | null {
  if (useBrainStore.getState().balance < MONSTER_PRICE) return null;
  const monster = unlockSecretMonster();
  if (monster) useBrainStore.getState().spendBrains(MONSTER_PRICE);
  return monster;
}
