import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** Настройки игры (UX/UI §6). В v1.0 живут только в localStorage. */
export interface GameSettings {
  /** Пешка сразу превращается в ферзя, без меню выбора. По умолчанию выкл. */
  autoQueen: boolean;
}

interface SettingsState extends GameSettings {
  setAutoQueen: (on: boolean) => void;
}

export const SETTINGS_KEY = 'chess.settings';
export const DEFAULT_SETTINGS: GameSettings = { autoQueen: false };

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      setAutoQueen: (autoQueen) => set({ autoQueen }),
    }),
    {
      name: SETTINGS_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s): GameSettings => ({ autoQueen: s.autoQueen }),
    },
  ),
);
