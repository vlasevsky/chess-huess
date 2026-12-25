'use client';

import type { QuestId } from '@chess/contract';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { localDateKey } from '@/features/daily/dailyStore';
import { useBrainStore } from '@/features/shop/brainStore';
import { rehydrate, syncAcrossTabs } from '@/features/shop/syncTabs';

export type { QuestId };

export interface Quest {
  id: QuestId;
  title: string;
  /** Что засчитывается. */
  hint: string;
  reward: number;
  image: string;
  /** Кнопка, пока цель не достигнута. */
  action: string;
}

/** «Цели дня» на главной (CHE-213, название — CHE-263). Не путать с «Задачей дня» (`dailyTasks`) — шахматной головоломкой. */
export const QUESTS: readonly Quest[] = [
  { id: 'win', title: 'Выиграть 1\u00a0игру', hint: 'С любым соперником', reward: 5, image: '/assets/theme/quests/win.webp', action: 'Играть' },
  { id: 'friend', title: 'Сыграть 1\u00a0игру с\u00a0другом', hint: 'По ссылке, до конца', reward: 5, image: '/assets/theme/quests/friend.webp', action: 'Пригласить' },
];

export const QUESTS_KEY = 'chess.dailyQuests';

interface QuestsState {
  /** Местная дата YYYY-MM-DD, к которой относятся `done` и `claimed`. */
  date: string | null;
  done: QuestId[];
  claimed: QuestId[];
  /** Сколько мозгов начислено при смене дня за награды, которые не забрали. */
  carried: number;
  /** Новый день: прошлые незабранные награды уходят на счёт, цели начинаются заново. */
  rollover: (now?: Date) => void;
  /** Партия закончилась. Засчитывается дню, в который она доиграна, и только если это сегодня. */
  recordGame: (game: { won: boolean; friend: boolean; finishedAt?: Date }, now?: Date) => void;
  /** Забрать награду: сколько мозгов начислено, 0 — нечего. */
  claim: (id: QuestId, now?: Date) => number;
}

const rewardOf = (ids: readonly QuestId[]): number => QUESTS.reduce((sum, q) => sum + (ids.includes(q.id) ? q.reward : 0), 0);

/** Перед начислением — свежие записи: в полночь две вкладки просыпаются разом, событие `storage` не успевает. */
function readFresh() {
  rehydrate(useQuestsStore);
  rehydrate(useBrainStore);
}

export const useQuestsStore = create<QuestsState>()(
  persist(
    (set, get) => ({
      date: null,
      done: [],
      claimed: [],
      carried: 0,

      rollover: (now = new Date()) => {
        const today = localDateKey(now);
        if (get().date === today) return;
        readFresh();
        const { date, done, claimed } = get();
        if (date === today) return;
        const carried = rewardOf(done.filter((id) => !claimed.includes(id)));
        set({ date: today, done: [], claimed: [], carried });
        if (carried > 0) useBrainStore.getState().addBrains(carried);
      },

      recordGame: ({ won, friend, finishedAt }, now = new Date()) => {
        get().rollover(now);
        // Вчерашняя партия, открытая сегодня снова, сегодняшнюю цель не закрывает.
        if (finishedAt && localDateKey(finishedAt) !== localDateKey(now)) return;
        const { done } = get();
        const fresh = ([won && 'win', friend && 'friend'] as const).filter((id): id is QuestId => !!id && !done.includes(id));
        if (fresh.length > 0) set({ done: [...done, ...fresh] });
      },

      claim: (id, now = new Date()) => {
        get().rollover(now);
        readFresh();
        const { done, claimed } = get();
        if (!done.includes(id) || claimed.includes(id)) return 0;
        const reward = rewardOf([id]);
        set({ claimed: [...claimed, id] });
        useBrainStore.getState().addBrains(reward);
        return reward;
      },
    }),
    {
      name: QUESTS_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ date, done, claimed }) => ({ date, done, claimed }),
    },
  ),
);

syncAcrossTabs(useQuestsStore);
