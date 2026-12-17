import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** Настройки игры (UX/UI §6). В v1.0 живут только в localStorage. */
export interface GameSettings {
  /** Подсвечивать доступные ходы выбранной фигуры. По умолчанию вкл. */
  showMoves: boolean;
  /** Пешка сразу превращается в ферзя, без меню выбора. По умолчанию выкл. */
  autoQueen: boolean;
}

interface SettingsState extends GameSettings {
  setShowMoves: (on: boolean) => void;
  setAutoQueen: (on: boolean) => void;
  setSettings: (s: GameSettings) => void;
}

export const SETTINGS_KEY = 'chess.settings';
export const DEFAULT_SETTINGS: GameSettings = { showMoves: true, autoQueen: false };

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      setShowMoves: (showMoves) => set({ showMoves }),
      setAutoQueen: (autoQueen) => set({ autoQueen }),
      setSettings: ({ showMoves, autoQueen }) => set({ showMoves, autoQueen }),
    }),
    {
      name: SETTINGS_KEY,
      // v1 хранила только autoQueen; недостающее поле берётся из DEFAULT_SETTINGS при слиянии.
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s): GameSettings => ({ showMoves: s.showMoves, autoQueen: s.autoQueen }),
    },
  ),
);
