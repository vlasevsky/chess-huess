// Состояние «Проверки хода» (CHE-44, CHE-182, CHE-228): у каждого цвета в партии первая проверка бесплатная, дальше цена растёт.
import { createEngine, START_FEN, type Engine } from '@chess/chess-core';
import { MOVE_CLASSES, type Color, type FEN, type MoveClass, type UCI } from '@chess/contract';
import { create } from 'zustand';
import { api } from '@/features/online/api';
import { isServerProgressActive, runAccountAction, useProgressSync } from '@/features/progress/progressSync';
import { useBrainStore } from '@/features/shop/brainStore';
import { runMoveCheck, type MoveCheckInput, type MoveCheckResult } from './check';

const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function colorOfCheckPly(plyZeroBased: number, initialFen: FEN = START_FEN): Color {
  const blackFirst = initialFen.split(' ')[1] === 'b';
  return (plyZeroBased + (blackFirst ? 1 : 0)) % 2 === 0 ? 'w' : 'b';
}

/** Цена первой, второй, третьей… проверки в мозгах (CHE-182). Дальше — последняя цена из списка. */
const CHECK_PRICES = [0, 1, 3, 5, 7, 10] as const;

/** Цена следующей проверки, если в этой партии этим цветом уже сделано `done` удачных. */
export const checkPrice = (done: number): number => CHECK_PRICES[Math.min(done, CHECK_PRICES.length - 1)]!;

/** Сколько мозгов ушло на `done` удачных проверок. */
export const checksCost = (done: number): number => Array.from({ length: done }, (_, i) => checkPrice(i)).reduce((a, b) => a + b, 0);

/**
 * localStorage: `chess.check.<gameId>.<color>` → `{ v: 1, ply, cls, all }`: последняя проверка и все
 * проверки партии. В записях до CHE-182 `all` нет. Серверный учёт — M4.
 */
export const CHECK_KEY_PREFIX = 'chess.check.';
export const checkKey = (gameId: string, color: Color) => `${CHECK_KEY_PREFIX}${gameId}.${color}`;

/** Удачная проверка. Сколько их в партии, такая и цена следующей; отмена хода их не убирает. */
export interface DoneCheck extends MoveCheckResult {
  /** Проверенный ход (`moveKey`); нет у записей до CHE-182. */
  move?: string;
}

/** Ход вместе с позицией до него: после отмены на том же полуходе может стоять другой ход. */
export const moveKey = (fenBefore: FEN, uci: UCI) => `${fenBefore} ${uci}`;

export interface CheckSlot {
  /** Идёт проверка. */
  checking: boolean;
  /** Полуход, проверка которого не удалась (не списывается); null — ошибки нет. */
  failedPly: number | null;
  /** Последняя проверка среди ходов, которые сейчас есть в партии. */
  result: MoveCheckResult | null;
  /** Все удачные проверки этого цвета в партии. */
  checks: readonly DoneCheck[];
}

interface MoveCheckState {
  gameId: string | null;
  slots: Record<Color, CheckSlot>;
  /** Сообщение об ошибке оплаты/сети для слота (CHE-228); хранится отдельно, чтобы не менять форму `CheckSlot`. */
  slotError: Record<Color, string | null>;
  /** Ходы партии (`moveKey` по полуходам); null — ещё не известны. */
  line: readonly string[] | null;
  /** Партия на экране: читает использованные проверки из localStorage, а для аккаунта — и с сервера (CHE-228). */
  bind: (gameId: string | null, side?: Color | null, initialFen?: FEN) => void;
  /** Ходы партии изменились: после отмены оценка отменённого хода не переходит на новый. */
  setLine: (line: readonly string[]) => void;
  /** Проверить ход стороны `color`. Повторный вызов во время проверки, для уже проверенного хода или без мозгов на цену — без эффекта. */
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

function parseCheck(v: unknown): DoneCheck | null {
  const { ply, cls, move } = (v ?? {}) as { ply?: unknown; cls?: unknown; move?: unknown };
  if (!Number.isInteger(ply) || (ply as number) < 0 || !isClass(cls)) return null;
  return { ply: ply as number, cls, ...(typeof move === 'string' ? { move } : {}) };
}

/** Удачные проверки партии. Запись до CHE-182 хранит только последнюю — считаем её одной. */
export function readChecks(gameId: string, color: Color): DoneCheck[] {
  const raw = storage()?.getItem(checkKey(gameId, color));
  if (!raw) return [];
  try {
    const saved = JSON.parse(raw) as { v?: unknown; all?: unknown };
    const last = parseCheck(saved);
    if (saved.v !== 1 || !last) return [];
    const all = Array.isArray(saved.all) ? saved.all.map(parseCheck).filter((c) => c !== null) : [];
    return all.length > 0 ? all : [last];
  } catch {
    return [];
  }
}

function writeChecks(gameId: string, color: Color, checks: readonly DoneCheck[]) {
  const last = checks[checks.length - 1]!;
  try {
    // Только сам ход, полуход и класс — ничего от движка.
    storage()?.setItem(checkKey(gameId, color), JSON.stringify({ v: 1, ply: last.ply, cls: last.cls, all: checks }));
  } catch {
    // квота или приватный режим: проверки не переживут перезагрузку
  }
}

const sameMove = (c: DoneCheck, ply: number, move: string | undefined) =>
  c.ply === ply && move !== undefined && (c.move === undefined || c.move === move);

/** Последняя по ходу партии проверка, чей ход в партии есть. */
function currentResult(checks: readonly DoneCheck[], line: readonly string[] | null): MoveCheckResult | null {
  let found: DoneCheck | null = null;
  for (const c of checks) {
    if (line && !sameMove(c, c.ply, line[c.ply])) continue;
    if (!found || c.ply >= found.ply) found = c;
  }
  return found && { ply: found.ply, cls: found.cls };
}

function freshSlot(gameId: string | null, color: Color): CheckSlot {
  const checks = gameId ? readChecks(gameId, color) : [];
  return { checking: false, failedPly: null, result: currentResult(checks, null), checks };
}

const freshSlots = (gameId: string | null): Record<Color, CheckSlot> => ({
  w: freshSlot(gameId, 'w'),
  b: freshSlot(gameId, 'b'),
});

export const useMoveCheck = create<MoveCheckState>((set, get) => {
  const patch = (color: Color, p: Partial<CheckSlot>) =>
    set((s) => ({ slots: { ...s.slots, [color]: { ...s.slots[color], ...p } } }));
  const setError = (color: Color, msg: string | null) =>
    set((s) => ({ slotError: { ...s.slotError, [color]: msg } }));

  return {
    gameId: null,
    slots: freshSlots(null),
    slotError: { w: null, b: null },
    line: null,

    bind: (gameId, side, initialFen = START_FEN) => {
      const serverMode = Boolean(gameId && UUID_RE.test(gameId) && isServerProgressActive());
      const keptLine = get().gameId === gameId ? get().line : null;
      // Для аккаунта не подмешиваем проверки чужого гостя из localStorage — берём с сервера (CHE-228).
      set({
        gameId,
        slots: serverMode ? freshSlots(null) : freshSlots(gameId),
        slotError: { w: null, b: null },
        line: keptLine,
      });
      if (!serverMode || !gameId) return;
      void api
        .moveChecks(gameId)
        .then((items) => {
          if (get().gameId !== gameId) return;
          const byColor: Record<Color, DoneCheck[]> = { w: [], b: [] };
          for (const item of items) {
            const ply0 = Math.max(0, item.ply - 1);
            const c = side ?? colorOfCheckPly(ply0, initialFen);
            byColor[c].push({ ply: ply0, cls: item.classification, move: moveKey(item.fenBefore, item.uci) });
          }
          const line = get().line;
          set((s) => ({
            slots: {
              w: { ...s.slots.w, checks: byColor.w, result: currentResult(byColor.w, line) },
              b: { ...s.slots.b, checks: byColor.b, result: currentResult(byColor.b, line) },
            },
          }));
        })
        .catch(() => {
          // Если сервер временно недоступен — при следующей проверке всё равно проверит `pay_check`.
        });
    },

    setLine: (line) =>
      set(({ slots: { w, b } }) => ({
        line,
        slots: {
          w: { ...w, result: currentResult(w.checks, line) },
          b: { ...b, result: currentResult(b.checks, line) },
        },
      })),

    check: async (color, input) => {
      const { gameId, slots } = get();
      const { checking, checks } = slots[color];
      const move = moveKey(input.fenBefore, input.uci);
      // Не проверяем повторно уже проверенный ход и не запускаем, если мозгов не хватает.
      if (!gameId || checking || checks.some((c) => sameMove(c, input.ply, move))) return;
      // Цена фиксируется по нажатию: её и спишем, когда проверка удастся.
      const price = checkPrice(checks.length);
      if (useBrainStore.getState().balance < price) return;
      const serverMode = UUID_RE.test(gameId) && isServerProgressActive();
      setError(color, null);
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
      if (!result) {
        patch(color, { checking: false, failedPly: input.ply });
        return;
      }
      if (serverMode) {
        const paid = await runAccountAction({
          type: 'pay_check',
          gameId,
          ply: input.ply + 1,
          fenBefore: input.fenBefore,
          uci: input.uci,
          classification: result.cls,
          price,
        });
        if (get().gameId !== gameId) return;
        if (!paid) {
          setError(color, useProgressSync.getState().actionError ?? 'Не удалось оплатить проверку. Мозги не списаны.');
          patch(color, { checking: false, failedPly: input.ply });
          return;
        }
        const curChecks = get().slots[color].checks;
        const done = curChecks.some((c) => sameMove(c, input.ply, move)) ? curChecks : [...curChecks, { ...result, move }];
        patch(color, { checking: false, checks: done, result: currentResult(done, get().line) });
        return;
      }
      // Пока считали, этот же ход проверили в другой вкладке: второй раз не списываем (CHE-265).
      const checked = readChecks(gameId, color);
      if (checked.some((c) => sameMove(c, input.ply, move))) {
        patch(color, { checking: false, checks: checked, result: currentResult(checked, get().line) });
        return;
      }
      // Пока считали, мозги потратили на другое: оценку не показываем, проверка не засчитана.
      if (!useBrainStore.getState().spendBrains(price)) {
        patch(color, { checking: false });
        return;
      }
      const done = [...get().slots[color].checks, { ...result, move }];
      writeChecks(gameId, color, done);
      patch(color, { checking: false, checks: done, result: currentResult(done, get().line) });
    },
  };
});

// Та же партия открыта в другой вкладке: счётчик и цена общие.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    const { gameId, slots, line } = useMoveCheck.getState();
    if (!gameId || e.newValue === null) return;
    for (const color of ['w', 'b'] as const) {
      if (e.key !== checkKey(gameId, color)) continue;
      const checks = readChecks(gameId, color);
      useMoveCheck.setState({
        slots: { ...slots, [color]: { ...slots[color], checks, result: currentResult(checks, line) } },
      });
    }
  });
}
