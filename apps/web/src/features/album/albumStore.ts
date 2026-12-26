'use client';

import type { AiLevel } from '@chess/contract';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { rehydrate, syncAcrossTabs } from '@/features/shop/syncTabs';

export interface AlbumMonster {
  /** Номер на карточке; картинка — `mNN.webp`. */
  no: number;
  name: string;
  /** Редкость: 1–3 звезды. */
  stars: 1 | 2 | 3;
  /** Открытый монстр: условие для закрытой карточки. Нет — монстр секретный (кроме стартового). */
  how?: string;
}

/** 20 монстров по порядку номеров (CHE-181). Номер нарисован на карточке и лежит в сохранениях: не менять. */
export const ALBUM: readonly AlbumMonster[] = [
  { no: 1, name: 'Рожок', stars: 1 },
  { no: 2, name: 'Сквиш', stars: 2 },
  { no: 3, name: 'Кепка', stars: 1 },
  { no: 4, name: 'Малыш', stars: 1, how: 'Победите Пупсика' },
  { no: 5, name: 'Знайка', stars: 2, how: 'Победите Знайку' },
  { no: 6, name: 'Бро', stars: 2, how: 'Победите Хитреца' },
  { no: 7, name: 'Профи', stars: 2, how: 'Победите Профессора' },
  { no: 8, name: 'Король', stars: 3, how: 'Победите Мегамозга' },
  { no: 9, name: 'Ворчун', stars: 3 },
  { no: 10, name: 'Ушастик', stars: 2, how: 'Сыграйте с другом по ссылке' },
  { no: 11, name: 'Слизняк', stars: 1 },
  { no: 12, name: 'Спарк', stars: 3 },
  { no: 13, name: 'Капитан', stars: 3 },
  { no: 14, name: 'Грибок', stars: 1 },
  { no: 15, name: 'Клык', stars: 2 },
  { no: 16, name: 'Няша', stars: 2 },
  { no: 17, name: 'Космо', stars: 3 },
  { no: 18, name: 'Огонёк', stars: 3, how: 'Победите ИИ с «Блестящим» ходом' },
  { no: 19, name: 'Пончик', stars: 1 },
  { no: 20, name: 'Астро', stars: 3 },
];

/** Кого даёт победа над уровнем ИИ: монстр альбома с тем же артом, что на аватаре соперника. */
export const AI_LEVEL_MONSTER: Record<AiLevel, number> = { 1: 4, 2: 5, 3: 6, 4: 7, 5: 8 };

/** Рожок открыт у всех с самого начала: он же аватар по умолчанию (CHE-181). */
export const FIRST_MONSTER = 1;

/** Ушастик: сыгранная партия с другом по ссылке. */
export const FRIEND_MONSTER = 10;

/** Огонёк: победа над ИИ, в которой разбор нашёл у игрока «Блестящий» ход. */
export const BRILLIANT_MONSTER = 18;

/** Секретные монстры (CHE-204): их дают 7-й день подарка, сложная задача дня и магазин (CHE-212). */
export const SECRET_MONSTERS: readonly AlbumMonster[] = ALBUM.filter((m) => m.no !== FIRST_MONSTER && !m.how);

/** Остались ли ненайденные секретные монстры. */
export const hasSecretMonster = (owned: readonly number[]): boolean => SECRET_MONSTERS.some((m) => !owned.includes(m.no));

/** Сколько разных монстров альбома найдено: повторы и чужие номера в сохранении не считаются. */
export const foundCount = (owned: readonly number[]): number => ALBUM.filter((m) => owned.includes(m.no)).length;

export const ALBUM_KEY = 'chess.album';

export const monsterImage = (no: number): string => `/assets/theme/album/m${String(no).padStart(2, '0')}.webp`;
/** Силуэт секретного монстра на закрытой карточке. */
export const silhouetteImage = (no: number): string => `/assets/theme/album/s${String(no).padStart(2, '0')}.webp`;
export const monsterByNo = (no: number): AlbumMonster | undefined => ALBUM.find((m) => m.no === no);

interface AlbumState {
  /** Номера полученных монстров. */
  owned: number[];
  /** Есть монстр, которого ещё не смотрели в альбоме. */
  unseen: boolean;
  open: boolean;
  /** Карточка, к которой вернулся игрок (CHE-297): альбом прокручен к ней. Не сохраняется. */
  card: number | null;
  setOpen: (open: boolean) => void;
  /** Открывает альбом на карточке `no`. */
  openAt: (no: number) => void;
  /** Выдаёт монстра один раз. `false` — он уже есть или такого номера нет. */
  unlock: (no: number) => boolean;
  /** Открывает монстра, который уже стоит на аватаре: без точки «новый». */
  keep: (no: number) => void;
}

export const useAlbumStore = create<AlbumState>()(
  persist(
    (set, get) => ({
      owned: [FIRST_MONSTER],
      unseen: false,
      open: false,
      card: null,
      setOpen: (open) => set(open ? { open, card: null, unseen: false } : { open }),
      openAt: (card) => set({ open: true, card, unseen: false }),
      unlock: (no) => {
        rehydrate(useAlbumStore);
        if (!monsterByNo(no) || get().owned.includes(no)) return false;
        set({ owned: [...get().owned, no], unseen: true });
        return true;
      },
      keep: (no) => {
        if (monsterByNo(no) && !get().owned.includes(no)) set({ owned: [...get().owned, no] });
      },
    }),
    {
      name: ALBUM_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ owned: s.owned, unseen: s.unseen }),
      // Коллекции, собранные до CHE-181, остаются как есть и получают Рожка.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<Pick<AlbumState, 'owned' | 'unseen'>>;
        const owned = Array.isArray(p.owned) ? p.owned : [];
        return { ...current, ...p, owned: [...new Set([FIRST_MONSTER, ...owned])] };
      },
    },
  ),
);

syncAcrossTabs(useAlbumStore);

/** Открывает случайного ещё не найденного секретного монстра. `null` — все уже в альбоме. */
export function unlockSecretMonster(): AlbumMonster | null {
  rehydrate(useAlbumStore);
  const { owned, unlock } = useAlbumStore.getState();
  const locked = SECRET_MONSTERS.filter((m) => !owned.includes(m.no));
  const pick = locked[Math.floor(Math.random() * locked.length)];
  return pick && unlock(pick.no) ? pick : null;
}
