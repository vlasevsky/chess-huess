import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { AccountSettings } from '@chess/contract';
import type { PieceSetId } from '@/components/board/theme';
import type { NotationStyle } from '@/features/game/notation';

let settingsPushListener: ((patch: Partial<AccountSettings>) => void) | null = null;
/** Регистрируется из `progressSync.ts`, чтобы избежать циклического импорта (CHE-228). */
export function setSettingsSyncHandler(fn: ((patch: Partial<AccountSettings>) => void) | null): void {
  settingsPushListener = fn;
}

/** Настройки игры (UX/UI §6). У гостя живут в localStorage, у аккаунта синхронизируются с сервером (кроме звука). */
export interface GameSettings {
  /** Подсвечивать доступные ходы выбранной фигуры. По умолчанию вкл. */
  showMoves: boolean;
  /** Пешка сразу превращается в ферзя, без меню выбора. По умолчанию выкл. */
  autoQueen: boolean;
  /** Предходы: ход, запланированный во время хода соперника (CHE-62). По умолчанию выкл. */
  premoves: boolean;
  /** Нотация ходов: значки фигур (♘f3) или русские буквы (Кf3) (CHE-87). */
  notation?: NotationStyle;
  /** Показывать координаты a–h и 1–8 на доске (CHE-113). По умолчанию вкл. */
  showCoords?: boolean;
  /** Набор фигур: 'master-hall' (2.5D Зал Мастера) или 'cburnett' (классические) (CHE-115). */
  pieceSet?: PieceSetId;
  /** Звуки ходов, взятий и шаха. По умолчанию вкл. */
  sound?: boolean;
  /** Уменьшить анимации ходов, наград и окон (CHE-286). Звук не меняет. По умолчанию выкл. */
  reduceMotion?: boolean;
}

interface SettingsState extends GameSettings {
  notation: NotationStyle;
  showCoords: boolean;
  pieceSet: PieceSetId;
  sound: boolean;
  reduceMotion: boolean;
  setShowMoves: (on: boolean) => void;
  setAutoQueen: (on: boolean) => void;
  setPremoves: (on: boolean) => void;
  setNotation: (notation: NotationStyle) => void;
  setShowCoords: (on: boolean) => void;
  setPieceSet: (pieceSet: PieceSetId) => void;
  setSound: (on: boolean) => void;
  setReduceMotion: (on: boolean) => void;
  setSettings: (s: GameSettings) => void;
}

export const SETTINGS_KEY = 'chess.settings';
export const DEFAULT_SETTINGS: Required<GameSettings> = {
  showMoves: true,
  autoQueen: false,
  premoves: true,
  notation: 'figurine',
  showCoords: true,
  pieceSet: 'master-hall',
  sound: true,
  reduceMotion: false,
};

export function applyReducedMotionAttr(on: boolean): void {
  if (typeof document === 'undefined') return;
  if (on) document.documentElement.dataset.reduceMotion = 'true';
  else delete document.documentElement.dataset.reduceMotion;
}

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      setShowMoves: (showMoves) => {
        set({ showMoves });
        settingsPushListener?.({ showMoves });
      },
      setAutoQueen: (autoQueen) => {
        set({ autoQueen });
        settingsPushListener?.({ autoQueen });
      },
      setPremoves: (premoves) => {
        set({ premoves });
        settingsPushListener?.({ premoves });
      },
      setNotation: (notation) => {
        set({ notation });
        settingsPushListener?.({ notation });
      },
      setShowCoords: (showCoords) => {
        set({ showCoords });
        settingsPushListener?.({ showCoords });
      },
      setPieceSet: (pieceSet) => {
        set({ pieceSet });
        settingsPushListener?.({ pieceSet });
      },
      setSound: (sound) => set({ sound }),
      setReduceMotion: (reduceMotion) => {
        applyReducedMotionAttr(reduceMotion);
        set({ reduceMotion });
      },
      setSettings: ({ showMoves, autoQueen, premoves, notation, showCoords, pieceSet, sound, reduceMotion }) => {
        set((s) => {
          const nextReduce = reduceMotion ?? s.reduceMotion;
          applyReducedMotionAttr(nextReduce);
          return {
            showMoves,
            autoQueen,
            premoves,
            notation: notation ?? s.notation,
            showCoords: showCoords ?? s.showCoords,
            pieceSet: pieceSet ?? s.pieceSet,
            sound: sound ?? s.sound,
            reduceMotion: nextReduce,
          };
        });
        settingsPushListener?.({
          showMoves,
          autoQueen,
          premoves,
          ...(notation ? { notation } : {}),
          ...(showCoords !== undefined ? { showCoords } : {}),
          ...(pieceSet ? { pieceSet } : {}),
        });
      },
    }),
    {
      name: SETTINGS_KEY,
      // v1: autoQueen, v2: premoves, v3: notation, v4: showCoords, v5: pieceSet, v6: autoQueen=false & premoves=true, v7: sound=true, v8: reduceMotion=false.
      version: 8,
      migrate: (saved, version) => {
        const merged = { ...DEFAULT_SETTINGS, ...(saved as Partial<GameSettings>) };
        if (version < 6) {
          merged.autoQueen = false;
          merged.premoves = true;
        }
        if (version < 7) {
          merged.sound = true;
        }
        if (version < 8) {
          merged.reduceMotion = false;
        }
        return merged;
      },
      storage: createJSONStorage(() => localStorage),
      partialize: (s): Required<GameSettings> => ({
        showMoves: s.showMoves,
        autoQueen: s.autoQueen,
        premoves: s.premoves,
        notation: s.notation,
        showCoords: s.showCoords,
        pieceSet: s.pieceSet,
        sound: s.sound,
        reduceMotion: s.reduceMotion,
      }),
      onRehydrateStorage: () => (state) => {
        if (state) applyReducedMotionAttr(state.reduceMotion);
      },
    },
  ),
);
