import type { AiLevel } from '@chess/contract';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { DEFAULT_LEVEL } from '@/features/ai/aiStore';
import { DEFAULT_PRESET, type PresetId } from '@/features/game/clock';
import type { ColorChoice } from './pickers';

export type HomeMode = 'rated' | 'ai' | 'friend';

export interface HomeChoice {
  mode: HomeMode;
  level: AiLevel;
  aiColor: ColorChoice;
  friendColor: ColorChoice;
  friendPreset: PresetId;
  ratedPreset: PresetId;
}

/** localStorage: последний выбор на главной (режим, уровень, цвет, время) — docs/design/home.md. */
export const HOME_KEY = 'chess.home';

export const DEFAULT_HOME: HomeChoice = {
  mode: 'ai',
  level: DEFAULT_LEVEL,
  aiColor: 'w',
  friendColor: 'random',
  friendPreset: DEFAULT_PRESET,
  ratedPreset: DEFAULT_PRESET,
};

interface HomeState extends HomeChoice {
  set: (patch: Partial<HomeChoice>) => void;
}

export const useHome = create<HomeState>()(
  persist((set) => ({ ...DEFAULT_HOME, set: (patch) => set(patch) }), {
    name: HOME_KEY,
    version: 2,
    // До второй версии был режим «вдвоём на одном экране» (CHE-222).
    migrate: (old) => {
      const saved = old as Partial<HomeChoice>;
      return (saved.mode as string) === 'local' ? { ...saved, mode: DEFAULT_HOME.mode } : saved;
    },
    storage: createJSONStorage(() => localStorage),
    // Читаем после гидрации (useEffect на главной), чтобы серверная разметка совпала с первой клиентской.
    skipHydration: true,
    partialize: ({ mode, level, aiColor, friendColor, friendPreset, ratedPreset }) => ({
      mode,
      level,
      aiColor,
      friendColor,
      friendPreset,
      ratedPreset,
    }),
  }),
);
