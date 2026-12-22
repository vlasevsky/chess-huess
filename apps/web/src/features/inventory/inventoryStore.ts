'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { useBrainStore } from '@/features/shop/brainStore';
import { syncAcrossTabs } from '@/features/shop/syncTabs';

export type BoardSkinId = 'cyan' | 'classic' | 'magic' | 'factory';
export type PieceSkinId = 'fluffy' | 'workers' | 'aliens' | 'dragons';
export type BgSkinId = 'light' | 'lab' | 'space' | 'castle';

export type SkinCategory = 'board' | 'pieces' | 'background';

export interface SkinItem<T extends string = string> {
  id: T;
  name: string;
  price: number;
  previewImg: string;
}

export const BOARD_SKINS: readonly SkinItem<BoardSkinId>[] = [
  { id: 'cyan', name: 'Бирюзовая', price: 0, previewImg: '/assets/skins/board-cyan.png' },
  { id: 'classic', name: 'Классическая', price: 150, previewImg: '/assets/skins/board-classic.png?v=3' },
  { id: 'magic', name: 'Магическая', price: 300, previewImg: '/assets/skins/board-magic.png?v=3' },
  { id: 'factory', name: 'Заводская', price: 500, previewImg: '/assets/skins/board-factory.png?v=3' },
];

export const PIECE_SKINS: readonly SkinItem<PieceSkinId>[] = [
  { id: 'fluffy', name: 'Пушистики', price: 0, previewImg: '/assets/skins/pieces-fluffy.png' },
  { id: 'workers', name: 'Работяги', price: 250, previewImg: '/assets/skins/pieces-workers.png?v=3' },
  { id: 'aliens', name: 'Пришельцы', price: 500, previewImg: '/assets/skins/pieces-aliens.png' },
  { id: 'dragons', name: 'Дракоши', price: 800, previewImg: '/assets/skins/pieces-dragons.png' },
];

export const BG_SKINS: readonly SkinItem<BgSkinId>[] = [
  { id: 'light', name: 'Светлый', price: 0, previewImg: '/assets/skins/bg-light.png?v=2' },
  { id: 'lab', name: 'Лаборатория', price: 200, previewImg: '/assets/skins/bg-lab.png?v=2' },
  { id: 'space', name: 'Космос', price: 450, previewImg: '/assets/skins/bg-space.png?v=2' },
  { id: 'castle', name: 'Замок', price: 1000, previewImg: '/assets/skins/bg-castle.png?v=2' },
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
  buyAndEquip: (category: SkinCategory, id: string) => 'ok' | 'need_brains' | 'owned';
  unlockRandomSkin: () => { category: SkinCategory; id: string; name: string } | null;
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

      unlockRandomSkin: () => {
        const s = get();
        const locked: { category: SkinCategory; id: string; name: string }[] = [];
        for (const b of BOARD_SKINS) if (!s.ownedBoards.includes(b.id)) locked.push({ category: 'board', id: b.id, name: `Доска «${b.name}»` });
        for (const p of PIECE_SKINS) if (!s.ownedPieces.includes(p.id)) locked.push({ category: 'pieces', id: p.id, name: `Фигуры «${p.name}»` });
        for (const bg of BG_SKINS) if (!s.ownedBackgrounds.includes(bg.id)) locked.push({ category: 'background', id: bg.id, name: `Фон «${bg.name}»` });
        if (locked.length === 0) return null;
        const pick = locked[Math.floor(Math.random() * locked.length)]!;
        if (pick.category === 'board') {
          set({ ownedBoards: [...s.ownedBoards, pick.id as BoardSkinId] });
        } else if (pick.category === 'pieces') {
          set({ ownedPieces: [...s.ownedPieces, pick.id as PieceSkinId] });
        } else {
          set({ ownedBackgrounds: [...s.ownedBackgrounds, pick.id as BgSkinId] });
        }
        return pick;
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
