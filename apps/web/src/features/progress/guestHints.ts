'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type GuestHintKind = 'monster' | 'bonusDay2' | 'skin';

export const GUEST_HINTS_KEY = 'chess.guestHints.v1';

/** Тексты одноразовых подсказок гостю (CHE-226). */
export const GUEST_HINT_TEXT: Readonly<Record<GuestHintKind, string>> = {
  monster: 'Сохраните альбом — войдите, чтобы не потерять монстров',
  bonusDay2: 'Ваша серия хранится только в этом браузере',
  skin: 'Создайте аккаунт, чтобы скин был на всех устройствах',
};

interface GuestHintsState {
  seen: Partial<Record<GuestHintKind, boolean>>;
  dismiss: (kind: GuestHintKind) => void;
}

export const useGuestHints = create<GuestHintsState>()(
  persist(
    (set) => ({
      seen: {},
      dismiss: (kind) => set((s) => (s.seen[kind] ? s : { seen: { ...s.seen, [kind]: true } })),
    }),
    {
      name: GUEST_HINTS_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ seen }) => ({ seen }),
    },
  ),
);
