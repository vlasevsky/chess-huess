// Режим «Найти лучший ход» на первом шаге своей ошибки (CHE-135, CHE-253).
import { classifyMove, createEngine, createGame, REVIEW_DEPTH, type Engine } from '@chess/chess-core';
import type { Color, Eval, FEN, SAN, UCI } from '@chess/contract';
import { create } from 'zustand';

export const RETRY_MAX_ATTEMPTS = 3;

export type RetryVerdict = 'correct' | 'close' | 'wrong';

export const RETRY_TEXT: Readonly<Record<RetryVerdict, string>> = {
  correct: 'Верно!',
  close: 'Неплохо, но есть лучше',
  wrong: 'Не то — попробуйте ещё',
};

/**
 * Оценка попытки игрока: точное совпадение с лучшим ходом или потеря в пределах «Отличный» → 'correct';
 * в пределах «Хороший» → 'close'; иначе → 'wrong'.
 */
export function judgeRetryMove(
  playedUci: UCI,
  bestUci: UCI,
  color: Color,
  evalBefore: Eval,
  evalAfter?: Eval | null,
): RetryVerdict {
  if (playedUci === bestUci) return 'correct';
  if (!evalAfter) return 'wrong';
  const cls = classifyMove(evalBefore, evalAfter, color, { isBest: false });
  if (cls === 'best' || cls === 'brilliant' || cls === 'great' || cls === 'excellent') return 'correct';
  if (cls === 'good') return 'close';
  return 'wrong';
}

/** Сколько сделанный ход стоит на доске, даже если ответ готов сразу. */
export const RETRY_SHOW_MS = 450;
/** Движок молчит дольше — «Не удалось проверить», попытка не считается. */
export const RETRY_TIMEOUT_MS = 8_000;

let engineFactory: () => Engine = createEngine;
let engine: Engine | null = null;

/** Подменить движок (тесты). */
export function setRetryEngineFactory(factory: (() => Engine) | null) {
  engineFactory = factory ?? createEngine;
}

function stopEngine() {
  engine?.dispose();
  engine = null;
}

async function evaluateAfter(fen: FEN): Promise<Eval> {
  engine ??= engineFactory();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Найти лучший ход: движок не ответил')), RETRY_TIMEOUT_MS);
  });
  try {
    return (await Promise.race([engine.evaluate(fen, { depth: REVIEW_DEPTH }), timeout])).eval;
  } catch (e) {
    stopEngine(); // следующая попытка — на новом движке
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** Задание: позиция до ошибки и лучший ход из разбора. */
export interface RetryTask {
  fenBefore: FEN;
  color: Color;
  best: UCI;
  evalBefore: Eval;
}

interface RetryState {
  /** 1-based полуход, на котором игрок ищет лучший ход; null — режим выключен. */
  ply: number | null;
  attempts: number;
  verdict: RetryVerdict | null;
  revealed: boolean;
  /** Ход, который сейчас проверяем: он стоит на доске. */
  tried: { uci: UCI; san: SAN } | null;
  /** Движок не ответил: попытка не засчитана. */
  failed: boolean;
  start: (ply: number) => void;
  /** Проверить ход игрока и засчитать попытку. */
  attempt: (task: RetryTask, uci: UCI) => Promise<void>;
  submit: (verdict: RetryVerdict) => void;
  reveal: () => void;
  close: () => void;
}

const idle = { ply: null, attempts: 0, verdict: null, revealed: false, tried: null, failed: false };

export const useReviewRetry = create<RetryState>((set, get) => ({
  ...idle,
  start: (ply) => set({ ...idle, ply }),
  attempt: async (task, uci) => {
    const { ply, tried, revealed } = get();
    if (ply === null || tried || revealed) return;
    const rules = createGame(task.fenBefore);
    const move = rules.move(uci);
    if (!move) return;
    const current = { uci: move.uci, san: move.san };
    set({ tried: current, failed: false });
    const shown = new Promise((resolve) => setTimeout(resolve, RETRY_SHOW_MS));
    let verdict: RetryVerdict | null = null;
    try {
      const evalAfter = move.uci === task.best ? null : await evaluateAfter(rules.fen());
      verdict = judgeRetryMove(move.uci, task.best, task.color, task.evalBefore, evalAfter);
    } catch (e) {
      if (get().tried === current) console.error('Не удалось проверить ход', e);
    }
    await shown;
    if (get().tried !== current) return; // ушли с этого хода
    set({ tried: null, failed: verdict === null });
    if (verdict) get().submit(verdict);
  },
  submit: (verdict) => {
    const nextAttempts = get().attempts + 1;
    const revealed = verdict === 'correct' || nextAttempts >= RETRY_MAX_ATTEMPTS;
    set({ attempts: nextAttempts, verdict, revealed });
  },
  reveal: () => set({ revealed: true, tried: null }),
  close: () => {
    if (get().ply === null) return;
    stopEngine();
    set(idle);
  },
}));
