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
    amount: 100,
    priceLabel: '$1.99',
    image: '/assets/theme/shop/pack-small.webp',
  },
  {
    id: 'medium',
    title: 'Банка мозгов',
    subtitle: 'Выгодный запас',
    amount: 300,
    priceLabel: '$4.99',
    image: '/assets/theme/shop/pack-medium.webp',
    badge: 'ХИТ!',
  },
  {
    id: 'mega',
    title: 'Сундук гения',
    subtitle: 'Максимум извилин',
    amount: 600,
    priceLabel: '$9.99',
    image: '/assets/theme/shop/pack-mega.webp',
  },
];

export const BRAINS_KEY = 'chess.brains.v1';

/** Стартовый баланс нового игрока (CHE-242). */
export const START_BRAINS = 50;
/** Старт до CHE-242: столько видит на счёте прежний игрок, который ни разу не тратил и не получал мозги. */
const OLD_START_BRAINS = 100;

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
      balance: START_BRAINS,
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
      name: BRAINS_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ balance: s.balance }),
    },
  ),
);

/**
 * Баланса в браузере ещё нет: сразу записывает стартовый. До CHE-242 он писался только при первой трате или награде,
 * поэтому прежнего игрока узнаём по другим записям игры — у него остаются его 100. Новый игрок записей не имеет:
 * первая из них — профиль, а он загружает этот модуль раньше себя.
 */
function saveStartBalance() {
  if (typeof window === 'undefined') return;
  try {
    if (localStorage.getItem(BRAINS_KEY) !== null) return;
    const played = Object.keys(localStorage).some((key) => key.startsWith('chess.'));
    useBrainStore.setState({ balance: played ? OLD_START_BRAINS : START_BRAINS });
  } catch {
    // localStorage закрыт: играем со стартовым балансом до закрытия вкладки.
  }
}

saveStartBalance();
syncAcrossTabs(useBrainStore);
