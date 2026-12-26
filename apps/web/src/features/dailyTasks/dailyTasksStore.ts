'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { unlockSecretMonster } from '@/features/album/albumStore';
import { localDateKey } from '@/features/daily/dailyStore';
import { useBrainStore } from '@/features/shop/brainStore';
import { TASK_DIFFICULTIES, type TaskDifficulty } from './puzzlesDb';
import { rehydrate, syncAcrossTabs } from '@/features/shop/syncTabs';

export const DAILY_TASKS_KEY = 'chess.dailyTasks';

interface DailyTasksState {
  /** Дата YYYY-MM-DD, на которую выбрана задача. */
  date: string | null;
  /** Выбранная на сегодня сложность (1 выбор в сутки). */
  chosenDifficulty: TaskDifficulty | null;
  /** Решена ли задача за сегодня. */
  solved: boolean;
  /** Использована ли единственная подсказка сегодня. */
  hintUsed: boolean;
  /** Монстр, открытый решением сегодняшней сложной задачи. */
  lastMonster: number | null;
  /** Открыта ли модалка выбора задачи. */
  modalOpen: boolean;

  setModalOpen: (open: boolean) => void;
  getTodayState: (now?: Date) => { chosenDifficulty: TaskDifficulty | null; solved: boolean; hintUsed: boolean };
  chooseDifficulty: (diff: TaskDifficulty, now?: Date) => boolean;
  consumeHint: (now?: Date) => boolean;
  markSolved: (now?: Date) => number;
}

export const useDailyTasksStore = create<DailyTasksState>()(
  persist(
    (set, get) => ({
      date: null,
      chosenDifficulty: null,
      solved: false,
      hintUsed: false,
      lastMonster: null,
      modalOpen: false,

      setModalOpen: (modalOpen) => set({ modalOpen }),

      getTodayState: (now = new Date()) => {
        const today = localDateKey(now);
        const s = get();
        if (s.date !== today) {
          return { chosenDifficulty: null, solved: false, hintUsed: false };
        }
        return { chosenDifficulty: s.chosenDifficulty, solved: s.solved, hintUsed: s.hintUsed };
      },

      chooseDifficulty: (diff, now = new Date()) => {
        const today = localDateKey(now);
        rehydrate(useDailyTasksStore);
        const s = get();
        if (s.date === today && s.chosenDifficulty && s.chosenDifficulty !== diff) {
          return false;
        }
        if (s.date !== today) {
          set({ date: today, chosenDifficulty: diff, solved: false, hintUsed: false, lastMonster: null });
        } else if (!s.chosenDifficulty) {
          set({ chosenDifficulty: diff });
        }
        return true;
      },

      consumeHint: (now = new Date()) => {
        const today = localDateKey(now);
        rehydrate(useDailyTasksStore);
        const s = get();
        if (s.date !== today || s.hintUsed || s.solved) return false;
        set({ hintUsed: true });
        return true;
      },

      markSolved: (now = new Date()) => {
        const today = localDateKey(now);
        rehydrate(useDailyTasksStore);
        const s = get();
        if (s.date !== today || !s.chosenDifficulty || s.solved) return 0;
        const meta = TASK_DIFFICULTIES.find((d) => d.id === s.chosenDifficulty);
        const reward = meta?.reward ?? 5;
        useBrainStore.getState().addBrains(reward);
        const monster = s.chosenDifficulty === 'hard' ? unlockSecretMonster() : null;
        set({ solved: true, lastMonster: monster?.no ?? null });
        return reward;
      },
    }),
    {
      name: DAILY_TASKS_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        date: s.date,
        chosenDifficulty: s.chosenDifficulty,
        solved: s.solved,
        hintUsed: s.hintUsed,
      }),
    },
  ),
);

syncAcrossTabs(useDailyTasksStore);
