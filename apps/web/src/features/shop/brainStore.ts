import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { rehydrate, syncAcrossTabs } from './syncTabs';

export interface BrainPack {
  id: 'small' | 'medium' | 'mega';
  title: string;
  amount: number;
  /** Цена после подключения платежей: сейчас наборы не продаются (CHE-261). */
  priceLabel: string;
  image: string;
  badge?: string;
}

export const BRAIN_PACKS: readonly BrainPack[] = [
  {
    id: 'small',
    title: 'Горсть мозгов',
    amount: 100,
    priceLabel: '$1.99',
    image: '/assets/theme/shop/pack-small.webp',
  },
  {
    id: 'medium',
    title: 'Банка мозгов',
    amount: 300,
    priceLabel: '$4.99',
    image: '/assets/theme/shop/pack-medium.webp',
    badge: 'ХИТ!',
  },
  {
    id: 'mega',
    title: 'Сундук гения',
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

/**
 * Тестовый магазин (CHE-261): наборы мозгов выдаются бесплатно. Включает `NEXT_PUBLIC_TEST_SHOP=1` при сборке,
 * в публичной версии переменной нет и наборов не видно (docs/deploy.md).
 */
export const isTestShop = (): boolean => process.env.NEXT_PUBLIC_TEST_SHOP === '1';

interface BrainState {
  balance: number;
  /**
   * С какой суммы начал этот игрок: 50 или прежние 100 (CHE-242). Заработанное считают от неё, а не от
   * `START_BRAINS`. `null` — баланс записан без старта: он неизвестен, по сумме не угадываем (CHE-219).
   */
  startBalance: number | null;
  /**
   * Сколько мозгов за всё время выдал тестовый магазин. Они входят в `balance`, но не в прогресс, который
   * переносится в аккаунт: переносить можно не больше `balance − testGranted` (меньше нуля — тестовые уже потрачены).
   */
  testGranted: number;
  /** Баланс записан до CHE-261, когда наборы выдавались без учёта: сколько в нём тестовых мозгов, неизвестно. */
  testUnknown: boolean;
  shopOpen: boolean;
  addBrains: (amount: number) => void;
  /** Набор из тестового магазина: начисляет мозги и запоминает, что они тестовые. Вне тестовой среды ничего не делает. */
  grantTestPack: (pack: BrainPack) => boolean;
  /** Списать `amount` мозгов. Возвращает false, если баланса не хватает. */
  spendBrains: (amount: number) => boolean;
  setShopOpen: (open: boolean) => void;
}

export const useBrainStore = create<BrainState>()(
  persist(
    (set, get) => ({
      balance: START_BRAINS,
      startBalance: START_BRAINS,
      testGranted: 0,
      testUnknown: false,
      shopOpen: false,
      // Перед каждой выдачей и тратой — последняя запись (CHE-265): событие `storage` могло не дойти,
      // а вкладка из кэша «назад/вперёд» не получает его вовсе.
      addBrains: (amount) => {
        rehydrate(useBrainStore);
        set((s) => ({ balance: s.balance + amount }));
      },
      grantTestPack: ({ amount }) => {
        if (!isTestShop()) return false;
        rehydrate(useBrainStore);
        set((s) => ({ balance: s.balance + amount, testGranted: s.testGranted + amount }));
        return true;
      },
      spendBrains: (amount) => {
        rehydrate(useBrainStore);
        if (get().balance < amount) return false;
        set((s) => ({ balance: s.balance - amount }));
        return true;
      },
      setShopOpen: (shopOpen) => set({ shopOpen }),
    }),
    {
      name: BRAINS_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ balance, startBalance, testGranted, testUnknown }) => ({ balance, startBalance, testGranted, testUnknown }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<Pick<BrainState, 'balance' | 'startBalance' | 'testGranted' | 'testUnknown'>>;
        if (p.balance === undefined) return { ...current, ...p };
        return {
          ...current,
          ...p,
          startBalance: p.startBalance ?? null,
          testUnknown: p.testGranted === undefined || (p.testUnknown ?? current.testUnknown),
        };
      },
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
    const start = played ? OLD_START_BRAINS : START_BRAINS;
    useBrainStore.setState({ balance: start, startBalance: start });
  } catch {
    // localStorage закрыт: играем со стартовым балансом до закрытия вкладки.
  }
}

saveStartBalance();
syncAcrossTabs(useBrainStore);
