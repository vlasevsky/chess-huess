import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { syncAcrossTabs } from './syncTabs';

export interface BrainPack {
  id: 'small' | 'medium' | 'mega';
  title: string;
  subtitle: string;
  amount: number;
  priceLabel: string;
  image: string;
  badge?: string;
}

export const BRAIN_PACKS: readonly BrainPack[] = [
  {
    id: 'small',
    title: 'Горсть мозгов',
    subtitle: 'На пару партий',
    amount: 50,
    priceLabel: '99 ₽',
    image: '/assets/theme/monsters/brain-small.png',
  },
  {
    id: 'medium',
    title: 'Банка мозгов',
    subtitle: 'Выгодный запас',
    amount: 250,
    priceLabel: '349 ₽',
    image: '/assets/theme/monsters/brain-medium.png',
  },
  {
    id: 'mega',
    title: 'Сундук гения',
    subtitle: 'Максимум извилин',
    amount: 1000,
    priceLabel: '890 ₽',
    image: '/assets/theme/monsters/brain-mega.png',
    badge: 'ХИТ!',
  },
];

interface BrainState {
  balance: number;
  shopOpen: boolean;
  addBrains: (amount: number) => void;
  /** Списать `amount` мозгов. Возвращает false, если баланса не хватает. */
  spendBrains: (amount: number) => boolean;
  setShopOpen: (open: boolean) => void;
}

export const useBrainStore = create<BrainState>()(
  persist(
    (set, get) => ({
      balance: 100,
      shopOpen: false,
      addBrains: (amount) => set((s) => ({ balance: s.balance + amount })),
      spendBrains: (amount) => {
        if (get().balance < amount) return false;
        set((s) => ({ balance: s.balance - amount }));
        return true;
      },
      setShopOpen: (shopOpen) => set({ shopOpen }),
    }),
    {
      name: 'chess.brains.v1',
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ balance: s.balance }),
    },
  ),
);

syncAcrossTabs(useBrainStore);
