'use client';

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { useBrainStore } from '@/features/shop/brainStore';

export type BoardSkinId = 'cyan' | 'classic' | 'magic' | 'factory';
export type PieceSkinId = 'fluffy' | 'workers' | 'slimes' | 'dino';
export type BgSkinId = 'light' | 'lab' | 'space' | 'castle';

export type SkinCategory = 'board' | 'pieces' | 'background';

export interface SkinItem<T extends string = string> {
  id: T;
  name: string;
  price: number;
  previewBg: string;
  previewAccent: string;
}

export const BOARD_SKINS: readonly SkinItem<BoardSkinId>[] = [
  { id: 'cyan', name: 'Бирюзовая', price: 0, previewBg: '#FFFFFF', previewAccent: '#38C9E0' },
  { id: 'classic', name: 'Классическая', price: 150, previewBg: '#F0D9B5', previewAccent: '#B58863' },
  { id: 'magic', name: 'Магическая', price: 300, previewBg: '#EAE2FF', previewAccent: '#7C4DFF' },
  { id: 'factory', name: 'Заводская', price: 500, previewBg: '#DCE3EA', previewAccent: '#526071' },
];

export const PIECE_SKINS: readonly SkinItem<PieceSkinId>[] = [
  { id: 'fluffy', name: 'Пушистики', price: 0, previewBg: '#FFFFFF', previewAccent: '#7C4DFF' },
  { id: 'workers', name: 'Работяги', price: 250, previewBg: '#FFF4CC', previewAccent: '#F59E0B' },
  { id: 'slimes', name: 'Слаймы', price: 500, previewBg: '#DCFCE7', previewAccent: '#10B981' },
  { id: 'dino', name: 'Дино', price: 800, previewBg: '#FFE4E6', previewAccent: '#EF4444' },
];

export const BG_SKINS: readonly SkinItem<BgSkinId>[] = [
  { id: 'light', name: 'Светлый', price: 0, previewBg: '#F5FAFD', previewAccent: '#48CBE2' },
  { id: 'lab', name: 'Лаборатория', price: 200, previewBg: '#DFF7F2', previewAccent: '#22C55E' },
  { id: 'space', name: 'Космос', price: 450, previewBg: '#1B1942', previewAccent: '#8B5CF6' },
  { id: 'castle', name: 'Замок', price: 1000, previewBg: '#3A2A24', previewAccent: '#F59E0B' },
];

export const INVENTORY_KEY = 'chess.inventory';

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
      version: 1,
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
