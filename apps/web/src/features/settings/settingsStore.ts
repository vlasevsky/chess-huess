import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** Настройки игры (UX/UI §6). В v1.0 живут только в localStorage. */
export interface GameSettings {
  /** Подсвечивать доступные ходы выбранной фигуры. По умолчанию вкл. */
  showMoves: boolean;
  /** Пешка сразу превращается в ферзя, без меню выбора. По умолчанию выкл. */
  autoQueen: boolean;
  /** Предходы: ход, запланированный во время хода соперника (CHE-62). По умолчанию выкл. */
  premoves: boolean;
}

interface SettingsState extends GameSettings {
  setShowMoves: (on: boolean) => void;
  setAutoQueen: (on: boolean) => void;
  setPremoves: (on: boolean) => void;
  setSettings: (s: GameSettings) => void;
}

export const SETTINGS_KEY = 'chess.settings';
export const DEFAULT_SETTINGS: GameSettings = { showMoves: true, autoQueen: false, premoves: false };

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      setShowMoves: (showMoves) => set({ showMoves }),
      setAutoQueen: (autoQueen) => set({ autoQueen }),
      setPremoves: (premoves) => set({ premoves }),
      setSettings: ({ showMoves, autoQueen, premoves }) => set({ showMoves, autoQueen, premoves }),
    }),
    {
      name: SETTINGS_KEY,
      // v1 хранила только autoQueen, v2 добавила premoves; недостающие поля берутся из DEFAULT_SETTINGS при слиянии.
      version: 2,
      migrate: (saved) => ({ ...DEFAULT_SETTINGS, ...(saved as Partial<GameSettings>) }),
      storage: createJSONStorage(() => localStorage),
      partialize: (s): GameSettings => ({ showMoves: s.showMoves, autoQueen: s.autoQueen, premoves: s.premoves }),
    },
  ),
);
