'use client';

import type { AlbumStep } from '@chess/contract';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { useInventoryStore, type SkinCategory } from '@/features/inventory/inventoryStore';
import { useBrainStore } from '@/features/shop/brainStore';
import { rehydrate, syncAcrossTabs } from '@/features/shop/syncTabs';
import { foundCount, useAlbumStore } from './albumStore';

/** Хуки серверной синхронизации наград альбома (регистрируются из `progressSync.ts`, чтобы избежать циклов, CHE-228, CHE-303). */
interface AlbumRewardSyncHandlers {
  isActive: () => boolean;
  isReady: () => boolean;
  claimSteps: (steps: readonly AlbumStep[]) => void;
  markSeen: (step: AlbumStep) => void;
}
let rewardSync: AlbumRewardSyncHandlers | null = null;
export function setAlbumRewardSyncHandlers(handlers: AlbumRewardSyncHandlers | null) {
  rewardSync = handlers;
}

export interface AlbumReward {
  /** Сколько монстров нужно собрать. Он же номер ступени в сохранении. */
  count: number;
  title: string;
  /** Подсказка на отметке прогресса. */
  tip: string;
  /** Подпись под отметкой: что это за награда, одним-двумя словами. */
  label: string;
  /** Значок отметки: крупный рисунок, понятный в 44–52 px (CHE-211). `image` — превью для окна награды. */
  icon: string;
  image: string;
  brains?: number;
  skin?: { category: SkinCategory; id: string };
}

/** Ступень с полным альбомом: вместе с фигурами даёт значок в профиле. */
export const FULL_ALBUM = 20;

/** Награды за сбор альбома (CHE-206). Число монстров у скинов совпадает с `albumMonsters` в каталоге Инвентаря. */
export const ALBUM_REWARDS: readonly AlbumReward[] = [
  { count: 5, title: '+50 мозгов', tip: '+50 мозгов', label: '50 мозгов', icon: '/assets/theme/album/reward-brains.webp', image: '/assets/theme/monsters/brain-medium.png', brains: 50 },
  { count: 10, title: 'Доска «Наклейки»', tip: 'доска «Наклейки»', label: 'Доска', icon: '/assets/theme/album/reward-board.webp', image: '/assets/skins/board-stickers.png', skin: { category: 'board', id: 'stickers' } },
  { count: 15, title: 'Фон «Альбом»', tip: 'фон «Альбом»', label: 'Фон', icon: '/assets/theme/album/reward-background.webp', image: '/assets/skins/bg-album.png', skin: { category: 'background', id: 'album' } },
  {
    count: FULL_ALBUM,
    title: 'Фигуры «Монстры альбома»',
    tip: 'фигуры «Монстры альбома» и значок «Полный альбом»',
    label: 'Фигуры',
    icon: '/assets/theme/album/reward-pieces.webp',
    image: '/assets/skins/pieces-album.png',
    skin: { category: 'pieces', id: 'album' },
  },
];

const plural = new Intl.PluralRules('ru');
const MONSTERS: Partial<Record<Intl.LDMLPluralRule, string>> = { one: 'монстр', few: 'монстра' };

/** Ближайшая награда при `count` найденных: сама ступень и сколько до неё, словами. `null` — все ступени пройдены. */
export function nextReward(count: number): { reward: AlbumReward; left: string } | null {
  const reward = ALBUM_REWARDS.find((r) => r.count > count);
  if (!reward) return null;
  const left = reward.count - count;
  return { reward, left: `${left}\u00a0${MONSTERS[plural.select(left)] ?? 'монстров'}` };
}

export const ALBUM_REWARDS_KEY = 'chess.album.rewards';

interface AlbumRewardsState {
  /** Полученные ступени. */
  claimed: number[];
  /** Ступени, про которые ещё не показали окно. Сама награда уже выдана. */
  queue: number[];
  /** Выдаёт все заслуженные, но не полученные награды: и новую ступень, и пропущенные до обновления. */
  claimDue: () => void;
  /** Окно первой награды закрыто: на очереди следующая. */
  next: () => void;
}

export const useAlbumRewards = create<AlbumRewardsState>()(
  persist(
    (set, get) => ({
      claimed: [],
      queue: [],
      claimDue: () => {
        const count = foundCount(useAlbumStore.getState().owned);
        const isDue = (r: AlbumReward) => r.count <= count && !get().claimed.includes(r.count);
        if (!ALBUM_REWARDS.some(isDue)) return;
        // Для аккаунта с активной серверной синхронизацией источник истины — сервер (CHE-303):
        // пока идёт загрузка (loading), локальную выдачу не запускаем.
        if (rewardSync?.isActive()) {
          if (!rewardSync.isReady()) return;
          const dueSteps = ALBUM_REWARDS.filter(isDue).map((r) => r.count as AlbumStep);
          if (dueSteps.length > 0) rewardSync.claimSteps(dueSteps);
          return;
        }
        // Другая вкладка могла выдать награду раньше, чем сюда дошло её событие.
        rehydrate(useAlbumRewards);
        const due = ALBUM_REWARDS.filter(isDue);
        if (due.length === 0) return;
        const counts = due.map((r) => r.count);
        set((s) => ({ claimed: [...s.claimed, ...counts], queue: [...s.queue, ...counts] }));
        for (const r of due) {
          if (r.brains) useBrainStore.getState().addBrains(r.brains);
          if (r.skin) useInventoryStore.getState().grant(r.skin.category, r.skin.id);
        }
      },
      next: () => {
        const closed = get().queue[0];
        set((s) => ({ queue: s.queue.slice(1) }));
        if (closed !== undefined && rewardSync?.isActive()) {
          rewardSync.markSeen(closed as AlbumStep);
        }
      },
    }),
    {
      name: ALBUM_REWARDS_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ claimed: s.claimed, queue: s.queue }),
    },
  ),
);

syncAcrossTabs(useAlbumRewards);
