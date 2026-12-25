'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { useBrainStore } from '@/features/shop/brainStore';
import { unlockSecretMonster } from '@/features/album/albumStore';
import { rehydrate, syncAcrossTabs } from '@/features/shop/syncTabs';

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
  { day: 3, brains: 10, label: '+10 МОЗГОВ', image: '/assets/theme/daily/brain-4.webp' },
  { day: 4, brains: 10, label: '+10 МОЗГОВ', image: '/assets/theme/daily/brain-4.webp' },
  { day: 5, brains: 15, label: '+15 МОЗГОВ', image: '/assets/theme/daily/brain-5.webp' },
  { day: 6, brains: 20, label: '+20 МОЗГОВ', image: '/assets/theme/daily/brain-6.webp' },
  { day: 7, brains: 40, isGrand: true, label: '+40 МОЗГОВ', image: '/assets/theme/daily/grand-album.webp' },
];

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
  /** Короткий тост после закрытия окна («Получено +N мозгов», CHE-294). */
  toastText: string | null;
  /** Монстр, открытый последней наградой (7-й день). */
  lastMonster: number | null;
  setOpen: (open: boolean) => void;
  clearToast: () => void;
  canClaimToday: (now?: Date) => boolean;
  claimToday: (now?: Date) => string | null;
}

function readStoredClaimDate(): string | null {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(DAILY_BONUS_KEY) : null;
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { state?: { lastClaimDate?: unknown } };
    return typeof parsed?.state?.lastClaimDate === 'string' ? parsed.state.lastClaimDate : null;
  } catch {
    return null;
  }
}

export const useDailyBonusStore = create<DailyBonusState>()(
  persist(
    (set, get) => ({
      streakDay: 1,
      lastClaimDate: null,
      open: false,
      lastRewardText: null,
      toastText: null,
      lastMonster: null,

      setOpen: (open) => set({ open }),
      clearToast: () => set({ toastText: null }),

      canClaimToday: (now = new Date()) => {
        const today = localDateKey(now);
        return get().lastClaimDate !== today && readStoredClaimDate() !== today;
      },

      claimToday: (now = new Date()) => {
        const today = localDateKey(now);
        rehydrate(useDailyBonusStore);
        const s = get();
        if (s.lastClaimDate === today) return null;

        const dayIndex = ((s.streakDay - 1) % 7) + 1;
        const reward = DAILY_REWARDS[dayIndex - 1]!;
        useBrainStore.getState().addBrains(reward.brains);
        const monster = reward.isGrand ? unlockSecretMonster() : null;
        // Монстра показывает своя плашка «Новый монстр в альбоме».
        const text = `Получено +${reward.brains} мозгов`;

        const nextDay = dayIndex >= 7 ? 1 : dayIndex + 1;
        set({
          lastClaimDate: today,
          streakDay: nextDay,
          lastRewardText: text,
          toastText: text,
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
