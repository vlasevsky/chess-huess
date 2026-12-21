import { create } from 'zustand';
import type { PieceColor, PieceKind } from './game/boardState';

/**
 * Тема доски — три независимых слоя (agents/frontend.md, docs/design/theme-master-hall.md):
 * фон, доска (рамка + клетки) и набор фигур. Каждый слой меняется отдельно и на лету,
 * без пересоздания позиции и ввода: доска только перечитывает картинки.
 */
export interface BackgroundLayer {
  id: string;
  /** CSS `background` слоя фона целиком (картинка, виньетка). */
  css: string;
  /** Приглушение фона: фон темнее доски (иерархия яркости темы). */
  filter?: string;
}

export interface BoardLayer {
  id: string;
  /** Рамка поверх сетки (прозрачный центр). Без рамки — null. */
  frame: string | null;
  /** Окно рамки: отступ сетки 8×8 от края, % стороны. */
  inset: number;
  /** Текстуры светлой и тёмной клетки (бесшовные), каждая клетка показывает свой кусок. */
  light: string;
  dark: string;
  /** Цвет координат на рамке. */
  coords: string;
}

export interface PieceSet {
  id: string;
  /** Картинка фигуры. */
  src: (color: PieceColor, kind: PieceKind) => string;
}

export interface BoardTheme {
  background: BackgroundLayer;
  board: BoardLayer;
  pieces: PieceSet;
}

const HALL = '/assets/theme/master-hall';

export const MASTER_HALL_BACKGROUND: BackgroundLayer = {
  id: 'master-hall',
  css: `radial-gradient(ellipse 75% 70% at 38% 50%, rgba(30, 22, 17, 0.32) 0%, rgba(18, 12, 8, 0.86) 66%, rgba(10, 6, 4, 0.96) 100%), url('${HALL}/bg-wood.png') center / 380px`,
};

export const MASTER_HALL_BOARD: BoardLayer = {
  id: 'master-hall',
  frame: null,
  inset: 2.2,
  light: `${HALL}/tile-light.png`,
  dark: `${HALL}/tile-dark.png`,
  coords: '#f3e2b4',
};

/** Кастомный 2.5D-сет фигур «Зал Мастера» (CHE-115): резная слоновая кость и полированный обсидиан с золотом. */
export const MASTER_HALL_PIECES: PieceSet = {
  id: 'master-hall',
  src: (color, kind) => `/assets/pieces/master-hall/${color}${kind.toUpperCase()}.png`,
};

/** Открытый сет cburnett (лицензия — apps/web/public/assets/LICENSES.md). Остаётся в настройках как «Классические фигуры». */
export const CBURNETT: PieceSet = {
  id: 'cburnett',
  src: (color, kind) => `/assets/pieces/cburnett/${color}${kind.toUpperCase()}.svg`,
};

export const PIECE_SETS = {
  'master-hall': MASTER_HALL_PIECES,
  cburnett: CBURNETT,
} as const;
export type PieceSetId = keyof typeof PIECE_SETS;

export const MASTER_HALL: BoardTheme = {
  background: MASTER_HALL_BACKGROUND,
  board: MASTER_HALL_BOARD,
  pieces: MASTER_HALL_PIECES,
};

interface ThemeState {
  theme: BoardTheme;
  /** Подменить один слой, не трогая остальные (скины v1.0.5). */
  setLayer: <K extends keyof BoardTheme>(layer: K, value: BoardTheme[K]) => void;
}

export const useBoardTheme = create<ThemeState>((set) => ({
  theme: MASTER_HALL,
  setLayer: (layer, value) => set((s) => ({ theme: { ...s.theme, [layer]: value } })),
}));
