// Состояние «Проверки хода» (CHE-44): по одной бесплатной проверке у каждого цвета в партии.
import { createEngine, type Engine } from '@chess/chess-core';
import { MOVE_CLASSES, type Color, type MoveClass } from '@chess/contract';
import { create } from 'zustand';
import { useBrainStore } from '@/features/shop/brainStore';
import { runMoveCheck, type MoveCheckInput, type MoveCheckResult } from './check';

/** Стоимость одной проверки хода в мозгах. */
export const CHECK_COST_BRAINS = 1;
/** Оставлено для совместимости с импортами. */
export const FREE_CHECKS = 1;

/** localStorage: `chess.check.<gameId>.<color>` → `{ v: 1, ply, cls }`. Серверный учёт — M4. */
export const CHECK_KEY_PREFIX = 'chess.check.';
export const checkKey = (gameId: string, color: Color) => `${CHECK_KEY_PREFIX}${gameId}.${color}`;

export interface CheckSlot {
  /** Идёт проверка. */
  checking: boolean;
  /** Полуход, проверка которого не удалась (не списывается); null — ошибки нет. */
  failedPly: number | null;
  /** Использованная проверка: полуход и класс. */
  result: MoveCheckResult | null;
}

const EMPTY_SLOT: CheckSlot = { checking: false, failedPly: null, result: null };

interface MoveCheckState {
  gameId: string | null;
  slots: Record<Color, CheckSlot>;
  /** Партия на экране: читает использованные проверки из localStorage. */
  bind: (gameId: string | null) => void;
  /** Проверить ход стороны `color`. Повторный вызов во время проверки или после использования — без эффекта. */
  check: (color: Color, input: MoveCheckInput) => Promise<void>;
}

/** Фабрика движка проверки: свой экземпляр на клик. Тесты подменяют. */
let engineFactory: () => Engine = () => createEngine();
export function setCheckEngineFactory(factory: (() => Engine) | null) {
  engineFactory = factory ?? (() => createEngine());
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

const isClass = (v: unknown): v is MoveClass => MOVE_CLASSES.includes(v as MoveClass);

export function readCheck(gameId: string, color: Color): MoveCheckResult | null {
  const raw = storage()?.getItem(checkKey(gameId, color));
  if (!raw) return null;
  try {
    const saved = JSON.parse(raw) as { v?: unknown; ply?: unknown; cls?: unknown };
    if (saved.v !== 1 || !Number.isInteger(saved.ply) || (saved.ply as number) < 0 || !isClass(saved.cls)) return null;
    return { ply: saved.ply as number, cls: saved.cls };
  } catch {
    return null;
  }
}

export function writeCheck(gameId: string, color: Color, result: MoveCheckResult) {
  try {
    // Только полуход и класс — ничего от движка.
    storage()?.setItem(checkKey(gameId, color), JSON.stringify({ v: 1, ply: result.ply, cls: result.cls }));
  } catch {
    // квота или приватный режим: проверка не переживёт перезагрузку
  }
}

const freshSlots = (gameId: string | null): Record<Color, CheckSlot> => ({
  w: { ...EMPTY_SLOT, result: gameId ? readCheck(gameId, 'w') : null },
  b: { ...EMPTY_SLOT, result: gameId ? readCheck(gameId, 'b') : null },
});

export const useMoveCheck = create<MoveCheckState>((set, get) => {
  const patch = (color: Color, p: Partial<CheckSlot>) =>
    set((s) => ({ slots: { ...s.slots, [color]: { ...s.slots[color], ...p } } }));

  return {
    gameId: null,
    slots: freshSlots(null),

    bind: (gameId) => set({ gameId, slots: freshSlots(gameId) }),

    check: async (color, input) => {
      const { gameId, slots } = get();
      // Не проверяем повторно уже проверенный полуход и не запускаем без мозгов на балансе.
      if (!gameId || slots[color].checking || slots[color].result?.ply === input.ply) return;
      if (useBrainStore.getState().balance < CHECK_COST_BRAINS) return;
      patch(color, { checking: true, failedPly: null });
      let result: MoveCheckResult | null = null;
      try {
        const r = await runMoveCheck(input, engineFactory);
        result = { ply: r.ply, cls: r.cls };
      } catch {
        // Без подробностей: в консоль не пишем ничего из ответа движка.
      }
      // Пока считали, открыли другую партию — результат не наш.
      if (get().gameId !== gameId) return;
      if (result) {
        useBrainStore.getState().spendBrains(CHECK_COST_BRAINS);
        writeCheck(gameId, color, result);
        patch(color, { checking: false, result });
      } else {
        patch(color, { checking: false, failedPly: input.ply });
      }
    },
  };
});
