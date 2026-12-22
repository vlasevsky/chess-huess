'use client';

import type { AiLevel } from '@chess/contract';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { syncAcrossTabs } from '@/features/shop/syncTabs';

export interface AlbumMonster {
  /** Номер на карточке; картинка — `mNN.webp`. */
  no: number;
  name: string;
  /** Редкость: 1–3 звезды. */
  stars: 1 | 2 | 3;
}

/** 20 монстров в порядке макета CHE-171: от обычных к редким. */
export const ALBUM: readonly AlbumMonster[] = [
  { no: 1, name: 'Рожок', stars: 1 },
  { no: 3, name: 'Кепка', stars: 1 },
  { no: 4, name: 'Малыш', stars: 1 },
  { no: 11, name: 'Слизняк', stars: 1 },
  { no: 14, name: 'Грибок', stars: 1 },
  { no: 19, name: 'Пончик', stars: 1 },
  { no: 2, name: 'Сквиш', stars: 2 },
  { no: 6, name: 'Бро', stars: 2 },
  { no: 7, name: 'Профи', stars: 2 },
  { no: 10, name: 'Ушастик', stars: 2 },
  { no: 15, name: 'Клык', stars: 2 },
  { no: 16, name: 'Няша', stars: 2 },
  { no: 5, name: 'Знайка', stars: 2 },
  { no: 9, name: 'Ворчун', stars: 3 },
  { no: 12, name: 'Спарк', stars: 3 },
  { no: 18, name: 'Огонёк', stars: 3 },
  { no: 13, name: 'Капитан', stars: 3 },
  { no: 17, name: 'Космо', stars: 3 },
  { no: 8, name: 'Король', stars: 3 },
  { no: 20, name: 'Астро', stars: 3 },
];

/** Кого даёт победа над уровнем ИИ: монстр альбома с тем же артом, что на аватаре соперника. */
export const AI_LEVEL_MONSTER: Record<AiLevel, number> = { 1: 4, 2: 5, 3: 6, 4: 7, 5: 8 };

export const ALBUM_KEY = 'chess.album';

export const monsterImage = (no: number): string => `/assets/theme/album/m${String(no).padStart(2, '0')}.webp`;
export const monsterByNo = (no: number): AlbumMonster | undefined => ALBUM.find((m) => m.no === no);

interface AlbumState {
  /** Номера полученных монстров. */
  owned: number[];
  /** Есть монстр, которого ещё не смотрели в альбоме. */
  unseen: boolean;
  open: boolean;
  setOpen: (open: boolean) => void;
  /** Выдаёт монстра один раз. `false` — он уже есть или такого номера нет. */
  unlock: (no: number) => boolean;
}

export const useAlbumStore = create<AlbumState>()(
  persist(
    (set, get) => ({
      owned: [],
      unseen: false,
      open: false,
      setOpen: (open) => set(open ? { open, unseen: false } : { open }),
      unlock: (no) => {
        if (!monsterByNo(no) || get().owned.includes(no)) return false;
        set({ owned: [...get().owned, no], unseen: true });
        return true;
      },
    }),
    {
      name: ALBUM_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ owned: s.owned, unseen: s.unseen }),
    },
  ),
);

syncAcrossTabs(useAlbumStore);
