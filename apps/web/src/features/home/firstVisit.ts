'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { HomeMode } from './homeStore';

export const FIRST_VISIT_KEY = 'chess.firstVisit.v1';

interface FirstVisitState {
  /** Контекстная подсказка у выбранного режима на главной уже скрыта (действие или пропуск). */
  homeHintDismissed: boolean;
  /** Подсказка выбора фигуры в первой партии уже скрыта (действие или пропуск). */
  matchHintDismissed: boolean;
  dismissHomeHint: () => void;
  dismissMatchHint: () => void;
}

export const useFirstVisit = create<FirstVisitState>()(
  persist(
    (set) => ({
      homeHintDismissed: false,
      matchHintDismissed: false,
      dismissHomeHint: () => set((s) => (s.homeHintDismissed ? s : { homeHintDismissed: true })),
      dismissMatchHint: () => set((s) => (s.matchHintDismissed ? s : { matchHintDismissed: true })),
    }),
    {
      name: FIRST_VISIT_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      partialize: ({ homeHintDismissed, matchHintDismissed }) => ({ homeHintDismissed, matchHintDismissed }),
    },
  ),
);

/** Короткая подсказка действия прямо у выбранного режима при первом визите (CHE-279). */
export function modeActionHint(mode: HomeMode, hasAccount: boolean): string {
  if (mode === 'friend') return 'Нажмите «Создать ссылку» и отправьте её другу.';
  if (mode === 'rated') {
    return hasAccount ? 'Нажмите «Найти соперника» — подберём равного по рейтингу.' : 'Создайте аккаунт, чтобы играть на рейтинг.';
  }
  return 'Нажмите «Начать партию» — сыграете с ИИ без регистрации.';
}
