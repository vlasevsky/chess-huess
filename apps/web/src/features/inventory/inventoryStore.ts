'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { useBrainStore } from '@/features/shop/brainStore';
import { rehydrate, syncAcrossTabs } from '@/features/shop/syncTabs';

export type BoardSkinId = 'cyan' | 'classic' | 'magic' | 'factory' | 'stickers';
export type PieceSkinId = 'fluffy' | 'workers' | 'aliens' | 'dragons' | 'album';
export type BgSkinId = 'light' | 'lab' | 'space' | 'castle' | 'album';

export type SkinCategory = 'board' | 'pieces' | 'background';

export interface SkinItem<T extends string = string> {
  id: T;
  name: string;
  price: number;
  previewImg: string;
  /** Награда альбома: за Мозги не продаётся, открывается за столько монстров (CHE-205). */
  albumMonsters?: number;
}

export const BOARD_SKINS: readonly SkinItem<BoardSkinId>[] = [
  { id: 'cyan', name: 'Базовая', price: 0, previewImg: '/assets/skins/board-base.svg' },
  { id: 'classic', name: 'Классическая', price: 50, previewImg: '/assets/skins/board-classic.png?v=3' },
  { id: 'magic', name: 'Магическая', price: 100, previewImg: '/assets/skins/board-magic.png?v=3' },
  { id: 'factory', name: 'Заводская', price: 200, previewImg: '/assets/skins/board-factory.png?v=3' },
  { id: 'stickers', name: 'Наклейки', price: 0, albumMonsters: 10, previewImg: '/assets/skins/board-stickers.png' },
];

export const PIECE_SKINS: readonly SkinItem<PieceSkinId>[] = [
  { id: 'fluffy', name: 'Пушистики', price: 0, previewImg: '/assets/skins/pieces-base.svg' },
  { id: 'workers', name: 'Работяги', price: 100, previewImg: '/assets/skins/pieces-workers.png?v=3' },
  { id: 'aliens', name: 'Пришельцы', price: 200, previewImg: '/assets/skins/pieces-aliens.png' },
  { id: 'dragons', name: 'Дракоши', price: 300, previewImg: '/assets/skins/pieces-dragons.png' },
  { id: 'album', name: 'Монстры альбома', price: 0, albumMonsters: 20, previewImg: '/assets/skins/pieces-album.png' },
];

export const BG_SKINS: readonly SkinItem<BgSkinId>[] = [
  { id: 'light', name: 'Светлый', price: 0, previewImg: '/assets/skins/bg-light.png?v=2' },
  { id: 'lab', name: 'Лаборатория', price: 75, previewImg: '/assets/skins/bg-lab.png?v=2' },
  { id: 'space', name: 'Космос', price: 150, previewImg: '/assets/skins/bg-space.png?v=2' },
  { id: 'castle', name: 'Замок', price: 350, previewImg: '/assets/skins/bg-castle.png?v=2' },
  { id: 'album', name: 'Альбом', price: 0, albumMonsters: 15, previewImg: '/assets/skins/bg-album.png' },
];

export const INVENTORY_KEY = 'chess.inventory';

/** Наборы, которые сменил новый арт (CHE-172): купленный старый набор становится новым на том же месте. */
const REPLACED_PIECES: Record<string, PieceSkinId> = { slimes: 'aliens', dino: 'dragons' };
const currentPieces = (id: string): PieceSkinId => REPLACED_PIECES[id] ?? (id as PieceSkinId);

interface InventoryState {
  board: BoardSkinId;
  pieces: PieceSkinId;
  background: BgSkinId;
  ownedBoards: BoardSkinId[];
  ownedPieces: PieceSkinId[];
  ownedBackgrounds: BgSkinId[];
  open: boolean;
  setOpen: (open: boolean) => void;
  equip: (category: SkinCategory, id: string) => void;
  buyAndEquip: (category: SkinCategory, id: string) => 'ok' | 'need_brains' | 'owned' | 'locked';
  /** Кладёт скин в инвентарь без оплаты и не надевает его: награда альбома (CHE-206). */
  grant: (category: SkinCategory, id: string) => void;
}

export function applySkinsToDocument(s: { board: BoardSkinId; pieces: PieceSkinId; background: BgSkinId }): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.boardSkin = s.board;
  document.documentElement.dataset.pieceSkin = s.pieces;
  document.documentElement.dataset.bgSkin = s.background;
}

export const useInventoryStore = create<InventoryState>()(
  persist(
    (set, get) => ({
      board: 'cyan',
      pieces: 'fluffy',
      background: 'light',
      ownedBoards: ['cyan'],
      ownedPieces: ['fluffy'],
      ownedBackgrounds: ['light'],
      open: false,
      setOpen: (open) => set({ open }),

      equip: (category, id) => {
        const s = get();
        if (category === 'board' && s.ownedBoards.includes(id as BoardSkinId)) {
          set({ board: id as BoardSkinId });
          applySkinsToDocument({ ...get(), board: id as BoardSkinId });
        } else if (category === 'pieces' && s.ownedPieces.includes(id as PieceSkinId)) {
          set({ pieces: id as PieceSkinId });
          applySkinsToDocument({ ...get(), pieces: id as PieceSkinId });
        } else if (category === 'background' && s.ownedBackgrounds.includes(id as BgSkinId)) {
          set({ background: id as BgSkinId });
          applySkinsToDocument({ ...get(), background: id as BgSkinId });
        }
      },

      buyAndEquip: (category, id) => {
        rehydrate(useInventoryStore);
        const s = get();
        const list = category === 'board' ? BOARD_SKINS : category === 'pieces' ? PIECE_SKINS : BG_SKINS;
        const item = list.find((x) => x.id === id);
        if (!item) return 'owned';
        const owned =
          category === 'board'
            ? s.ownedBoards.includes(id as BoardSkinId)
            : category === 'pieces'
              ? s.ownedPieces.includes(id as PieceSkinId)
              : s.ownedBackgrounds.includes(id as BgSkinId);
        if (owned) {
          s.equip(category, id);
          return 'owned';
        }
        if (item.albumMonsters !== undefined) return 'locked';
        if (item.price > 0 && !useBrainStore.getState().spendBrains(item.price)) {
          return 'need_brains';
        }
        if (category === 'board') {
          set({ ownedBoards: [...s.ownedBoards, id as BoardSkinId], board: id as BoardSkinId });
        } else if (category === 'pieces') {
          set({ ownedPieces: [...s.ownedPieces, id as PieceSkinId], pieces: id as PieceSkinId });
        } else {
          set({ ownedBackgrounds: [...s.ownedBackgrounds, id as BgSkinId], background: id as BgSkinId });
        }
        applySkinsToDocument(get());
        return 'ok';
      },

      grant: (category, id) => {
        rehydrate(useInventoryStore);
        const s = get();
        if (category === 'board') {
          if (!s.ownedBoards.includes(id as BoardSkinId)) set({ ownedBoards: [...s.ownedBoards, id as BoardSkinId] });
        } else if (category === 'pieces') {
          if (!s.ownedPieces.includes(id as PieceSkinId)) set({ ownedPieces: [...s.ownedPieces, id as PieceSkinId] });
        } else if (!s.ownedBackgrounds.includes(id as BgSkinId)) {
          set({ ownedBackgrounds: [...s.ownedBackgrounds, id as BgSkinId] });
        }
      },
    }),
    {
      name: INVENTORY_KEY,
      version: 3,
      migrate: (persisted) => {
        const s = (persisted as Partial<InventoryState>) ?? {};
        return {
          board: s.board ?? 'cyan',
          pieces: currentPieces(s.pieces ?? 'fluffy'),
          background: s.background ?? 'light',
          ownedBoards: Array.isArray(s.ownedBoards) && s.ownedBoards.length ? s.ownedBoards : ['cyan'],
          ownedPieces: Array.isArray(s.ownedPieces) && s.ownedPieces.length ? s.ownedPieces.map(currentPieces) : ['fluffy'],
          ownedBackgrounds: Array.isArray(s.ownedBackgrounds) && s.ownedBackgrounds.length ? s.ownedBackgrounds : ['light'],
        };
      },
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        board: s.board,
        pieces: s.pieces,
        background: s.background,
        ownedBoards: s.ownedBoards,
        ownedPieces: s.ownedPieces,
        ownedBackgrounds: s.ownedBackgrounds,
      }),
      onRehydrateStorage: () => (state) => {
        if (state) applySkinsToDocument(state);
      },
    },
  ),
);

syncAcrossTabs(useInventoryStore);
