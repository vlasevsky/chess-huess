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
  css: `radial-gradient(ellipse 75% 70% at 38% 50%, rgba(18, 12, 8, 0) 0%, rgba(18, 12, 8, 0.35) 62%, rgba(10, 6, 4, 0.82) 100%), url('${HALL}/bg-table.webp') center / cover no-repeat`,
  filter: 'brightness(0.86) saturate(0.95)',
};

export const MASTER_HALL_BOARD: BoardLayer = {
  id: 'master-hall',
  frame: `${HALL}/board-frame.webp`,
  inset: 11.8,
  light: `${HALL}/tile-light.webp`,
  dark: `${HALL}/tile-dark.webp`,
  coords: '#f3e2b4',
};

/** Открытый сет cburnett (лицензия — apps/web/public/assets/LICENSES.md). */
export const CBURNETT: PieceSet = {
  id: 'cburnett',
  src: (color, kind) => `/assets/pieces/cburnett/${color}${kind.toUpperCase()}.svg`,
};

export const MASTER_HALL: BoardTheme = {
  background: MASTER_HALL_BACKGROUND,
  board: MASTER_HALL_BOARD,
  pieces: CBURNETT,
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
