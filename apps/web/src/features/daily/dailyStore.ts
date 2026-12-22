'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { useBrainStore } from '@/features/shop/brainStore';
import { AI_LEVEL_MONSTER, ALBUM, useAlbumStore, type AlbumMonster } from '@/features/album/albumStore';
import { syncAcrossTabs } from '@/features/shop/syncTabs';

export interface DailyReward {
  day: number;
  brains: number;
  isGrand?: boolean;
  label: string;
  image: string;
}

/** Имена файлов новые, а не перезаписанные: `/assets` кэшируется в браузере на год (next.config.ts). */
export const DAILY_REWARDS: readonly DailyReward[] = [
  { day: 1, brains: 5, label: '+5 МОЗГОВ', image: '/assets/theme/daily/brain-1.webp' },
  { day: 2, brains: 5, label: '+5 МОЗГОВ', image: '/assets/theme/daily/brain-one.webp' },
  { day: 3, brains: 10, label: '+10 МОЗГОВ', image: '/assets/theme/daily/brain-2.webp' },
  { day: 4, brains: 10, label: '+10 МОЗГОВ', image: '/assets/theme/daily/brain-4.webp' },
  { day: 5, brains: 15, label: '+15 МОЗГОВ', image: '/assets/theme/daily/brain-5.webp' },
  { day: 6, brains: 15, label: '+15 МОЗГОВ', image: '/assets/theme/daily/brain-6.webp' },
  { day: 7, brains: 40, isGrand: true, label: '+40 МОЗГОВ', image: '/assets/theme/daily/grand-album.webp' },
];

/** Монстры 7-го дня и сложной задачи дня: все, кроме тех, что дают победы над ИИ. */
export const BONUS_MONSTERS: readonly AlbumMonster[] = ALBUM.filter(
  (m) => !Object.values(AI_LEVEL_MONSTER).includes(m.no),
);

/** Остались ли ненайденные монстры, которых даёт бонус и сложная задача. */
export const hasBonusMonster = (owned: readonly number[]): boolean => BONUS_MONSTERS.some((m) => !owned.includes(m.no));

/** Открывает случайного ещё не полученного монстра бонуса. `null` — все уже в альбоме. */
export function unlockBonusMonster(): AlbumMonster | null {
  const { owned, unlock } = useAlbumStore.getState();
  const locked = BONUS_MONSTERS.filter((m) => !owned.includes(m.no));
  const pick = locked[Math.floor(Math.random() * locked.length)];
  return pick && unlock(pick.no) ? pick : null;
}

export const DAILY_BONUS_KEY = 'chess.dailyBonus';

/** Локальная дата YYYY-MM-DD (для сброса в 00:00). */
export function localDateKey(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Секунд до локальной полуночи 00:00. */
export function secondsUntilMidnight(d = new Date()): number {
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0);
  return Math.max(0, Math.floor((next.getTime() - d.getTime()) / 1000));
}

export function formatCountdown(sec: number): string {
  const h = String(Math.floor(sec / 3600)).padStart(2, '0');
  const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

interface DailyBonusState {
  /** Текущий активный день цикла 1..7. */
  streakDay: number;
  /** Дата последнего получения YYYY-MM-DD. */
  lastClaimDate: string | null;
  open: boolean;
  lastRewardText: string | null;
  /** Монстр, открытый последней наградой (7-й день). */
  lastMonster: number | null;
  setOpen: (open: boolean) => void;
  canClaimToday: (now?: Date) => boolean;
  claimToday: (now?: Date) => string | null;
}

export const useDailyBonusStore = create<DailyBonusState>()(
  persist(
    (set, get) => ({
      streakDay: 1,
      lastClaimDate: null,
      open: false,
      lastRewardText: null,
      lastMonster: null,

      setOpen: (open) => set({ open }),

      canClaimToday: (now = new Date()) => get().lastClaimDate !== localDateKey(now),

      claimToday: (now = new Date()) => {
        const today = localDateKey(now);
        const s = get();
        if (s.lastClaimDate === today) return null;

        const dayIndex = ((s.streakDay - 1) % 7) + 1;
        const reward = DAILY_REWARDS[dayIndex - 1]!;
        useBrainStore.getState().addBrains(reward.brains);
        const monster = reward.isGrand ? unlockBonusMonster() : null;
        const text = monster
          ? `+${reward.brains} мозгов и монстр «${monster.name}» в альбом!`
          : `Начислено +${reward.brains} мозгов!`;

        const nextDay = dayIndex >= 7 ? 1 : dayIndex + 1;
        set({
          lastClaimDate: today,
          streakDay: nextDay,
          lastRewardText: text,
          lastMonster: monster?.no ?? null,
        });
        return text;
      },
    }),
    {
      name: DAILY_BONUS_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ streakDay: s.streakDay, lastClaimDate: s.lastClaimDate }),
    },
  ),
);

syncAcrossTabs(useDailyBonusStore);
