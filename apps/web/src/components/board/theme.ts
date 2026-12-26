import { create } from 'zustand';
import { useMemo } from 'react';
import { useInventoryStore, type BoardSkinId, type PieceSkinId } from '@/features/inventory/inventoryStore';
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
  /** Картинка доски целиком (рамка + клетки) под сеткой. Клетки прозрачные, подсветки ложатся поверх. */
  art?: string;
  /** Текстуры светлой и тёмной клетки (бесшовные), каждая клетка показывает свой кусок. */
  light: string;
  dark: string;
  /** Цвет координат на рамке. */
  coords: string;
}

export interface PieceSet {
  id: string;
  /** Живые фигуры: доска рисует их через MonsterPiece (дыхание, дрожь, пот), а не обычной картинкой. */
  animated?: boolean;
  /** Картинка фигуры. */
  src: (color: PieceColor, kind: PieceKind) => string;
}

export interface BoardTheme {
  background: BackgroundLayer;
  board: BoardLayer;
  pieces: PieceSet;
}

/** Базовый фон (CHE-170): небо с облаками и звёздами. Под картинкой — близкий по тону градиент, пока она грузится. */
export const MASTER_HALL_BACKGROUND_ART = '/assets/theme/master-hall/bg-sky.webp?v=1';

export const MASTER_HALL_BACKGROUND: BackgroundLayer = {
  id: 'master-hall',
  css: `url('${MASTER_HALL_BACKGROUND_ART}') var(--bg-sky-pos) / cover no-repeat, radial-gradient(circle at 18% 22%, rgba(72, 203, 226, 0.14) 0%, transparent 42%), radial-gradient(circle at 82% 78%, rgba(123, 82, 220, 0.1) 0%, transparent 44%), linear-gradient(160deg, #F5FAFD 0%, #EAF4FA 55%, #EFF7FC 100%)`,
};

export const MASTER_HALL_BOARD: BoardLayer = {
  id: 'master-hall',
  frame: null,
  light: '',
  dark: '',
  coords: '#232B3D',
};

/** Кастомный векторный сет фигур «Зал Мастера» (CHE-115): слоновая кость и обсидиан с чётким контуром. */
export const MASTER_HALL_PIECES: PieceSet = {
  id: 'master-hall',
  animated: true,
  src: (color, kind) => `/assets/pieces/master-hall/${color}${kind.toUpperCase()}.svg?v=2`,
};

/** Открытый сет cburnett (лицензия — apps/web/public/assets/LICENSES.md). Остаётся в настройках как «Классические фигуры». */
export const CBURNETT: PieceSet = {
  id: 'cburnett',
  src: (color, kind) => `/assets/pieces/cburnett/${color}${kind.toUpperCase()}.svg`,
};

/** Купленные доски из Инвентаря (CHE-164, арт CHE-172). Отступ сетки у каждой свой — `--frame-inset` в globals.css. */
const SKIN_BOARDS: Partial<Record<BoardSkinId, BoardLayer>> = {
  classic: skinBoard('classic'),
  magic: skinBoard('magic'),
  factory: skinBoard('factory'),
  stickers: skinBoard('stickers'),
};

export function boardArtUrl(id: BoardSkinId): string {
  return `/assets/skins/boards/${id}.webp?v=2`;
}

function skinBoard(id: BoardSkinId): BoardLayer {
  return { ...MASTER_HALL_BOARD, id, art: boardArtUrl(id) };
}

/** Купленные наборы фигур из Инвентаря (CHE-165, арт CHE-172). */
const SKIN_PIECES: Partial<Record<PieceSkinId, PieceSet>> = {
  workers: skinPieces('workers'),
  aliens: skinPieces('aliens'),
  dragons: skinPieces('dragons'),
  album: skinPieces('album'),
};

function skinPieces(id: PieceSkinId): PieceSet {
  return { id, animated: true, src: (color, kind) => `/assets/skins/pieces/${id}/${color}${kind.toUpperCase()}.png?v=2` };
}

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

/** Тема с учётом скинов Инвентаря: базовый скин слоя («Базовая», «Пушистики») оставляет слой темы. */
export function useSkinnedTheme(): BoardTheme {
  const theme = useBoardTheme((s) => s.theme);
  const board = useInventoryStore((s) => s.preview.board ?? s.board);
  const pieces = useInventoryStore((s) => s.preview.pieces ?? s.pieces);
  return useMemo(
    () => ({ ...theme, board: SKIN_BOARDS[board] ?? theme.board, pieces: SKIN_PIECES[pieces] ?? theme.pieces }),
    [theme, board, pieces],
  );
}
