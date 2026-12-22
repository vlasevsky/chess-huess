'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { useBrainStore } from '@/features/shop/brainStore';
import { useInventoryStore } from '@/features/inventory/inventoryStore';
import { syncAcrossTabs } from '@/features/shop/syncTabs';

export interface DailyReward {
  day: number;
  brains: number;
  isGrand?: boolean;
  label: string;
  image: string;
}

export const DAILY_REWARDS: readonly DailyReward[] = [
  { day: 1, brains: 10, label: '+10 МОЗГОВ', image: '/assets/theme/monsters/brain-icon.png' },
  { day: 2, brains: 25, label: '+25 МОЗГОВ', image: '/assets/theme/monsters/brain-small.png' },
  { day: 3, brains: 50, label: '+50 МОЗГОВ', image: '/assets/theme/monsters/brain-small.png' },
  { day: 4, brains: 75, label: '+75 МОЗГОВ', image: '/assets/theme/monsters/brain-medium.png' },
  { day: 5, brains: 100, label: '+100 МОЗГОВ', image: '/assets/theme/monsters/brain-medium.png' },
  { day: 6, brains: 150, label: '+150 МОЗГОВ', image: '/assets/theme/monsters/brain-mega.png' },
  { day: 7, brains: 300, isGrand: true, label: 'СЛУЧАЙНЫЙ РЕДКИЙ СКИН!', image: '/assets/theme/monsters/icon-daily.png' },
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

      setOpen: (open) => set({ open }),

      canClaimToday: (now = new Date()) => get().lastClaimDate !== localDateKey(now),

      claimToday: (now = new Date()) => {
        const today = localDateKey(now);
        const s = get();
        if (s.lastClaimDate === today) return null;

        const dayIndex = ((s.streakDay - 1) % 7) + 1;
        const reward = DAILY_REWARDS[dayIndex - 1]!;
        let text: string;
        if (reward.isGrand) {
          const skin = useInventoryStore.getState().unlockRandomSkin();
          if (skin) {
            text = `Открыт редкий скин: ${skin.name}!`;
          } else {
            useBrainStore.getState().addBrains(reward.brains);
            text = `Все скины открыты! Начислено +${reward.brains} мозгов!`;
          }
        } else {
          useBrainStore.getState().addBrains(reward.brains);
          text = `Начислено +${reward.brains} мозгов!`;
        }

        const nextDay = dayIndex >= 7 ? 1 : dayIndex + 1;
        set({
          lastClaimDate: today,
          streakDay: nextDay,
          lastRewardText: text,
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
