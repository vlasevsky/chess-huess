// Режим «Найти лучший ход» в карточке ошибки разбора (CHE-135).
import { classifyMove, createGame } from '@chess/chess-core';
import type { Color, Eval, FEN, MoveClass, UCI } from '@chess/contract';
import { create } from 'zustand';

export const RETRY_MAX_ATTEMPTS = 3;

export const RETRYABLE_CLASSES: ReadonlySet<MoveClass> = new Set(['inaccuracy', 'mistake', 'miss', 'blunder']);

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

export function isLegalRetryMove(fenBefore: FEN, uci: UCI): boolean {
  return createGame(fenBefore).move(uci) !== null;
}

interface RetryState {
  /** 1-based полуход, на котором игрок ищет лучший ход; null — режим выключен. */
  ply: number | null;
  attempts: number;
  verdict: RetryVerdict | null;
  revealed: boolean;
  start: (ply: number) => void;
  submit: (verdict: RetryVerdict) => void;
  reveal: () => void;
  close: () => void;
}

export const useReviewRetry = create<RetryState>((set, get) => ({
  ply: null,
  attempts: 0,
  verdict: null,
  revealed: false,
  start: (ply) => set({ ply, attempts: 0, verdict: null, revealed: false }),
  submit: (verdict) => {
    const nextAttempts = get().attempts + 1;
    const revealed = verdict === 'correct' || nextAttempts >= RETRY_MAX_ATTEMPTS;
    set({ attempts: nextAttempts, verdict, revealed });
  },
  reveal: () => set({ revealed: true }),
  close: () => set({ ply: null, attempts: 0, verdict: null, revealed: false }),
}));
