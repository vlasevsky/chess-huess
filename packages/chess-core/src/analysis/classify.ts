// Классификация хода и точность. Решения CHE-41, Q2–Q7. Пороги — в README пакета.
import type { Color, Eval, MoveClass } from '@chess/contract';
import { other, winPercentFor } from './win';

/** Контекст хода, который считает `analyzeGame` (контракт §5, `MoveContext`). */
export interface MoveContext {
  /** Ход совпал с лучшим ходом движка. */
  isBest?: boolean;
  /** Реальная жертва по правилу «Блестящего» (`isSacrifice` из этого модуля). */
  isSacrifice?: boolean;
  /** Единственный легальный ход. */
  onlyMove?: boolean;
}

/** Верхние границы потери win% ходящего (включительно) для каждого класса. */
export const LOSS_THRESHOLDS = {
  best: 0.5,
  excellent: 2,
  good: 5,
  inaccuracy: 10,
  mistake: 20,
} as const;

/** Условия «Блестящего» по win% ходящего (Q4 c, d) и допустимая потеря (Q4 a). */
export const BRILLIANT_RULES = { maxLoss: 2, minWinAfter: 50, maxWinBefore: 90 } as const;

/** win% ходящего до и после хода и потеря (≥ 0). */
export function moveLoss(evalBefore: Eval, evalAfter: Eval, color: Color) {
  const before = winPercentFor(evalBefore, color, color);
  const after = winPercentFor(evalAfter, color, other(color));
  return { before, after, loss: Math.max(0, before - after) };
}

/**
 * Класс хода стороны `color` по оценкам до и после (обе со стороны белых).
 * Без `ctx` — максимум `excellent`: `best` требует знания хода движка, `brilliant` — жертвы.
 * `book` не выставляется (дебютной базы в v1.0 нет).
 */
export function classifyMove(evalBefore: Eval, evalAfter: Eval, color: Color, ctx?: MoveContext): MoveClass {
  const { before, after, loss } = moveLoss(evalBefore, evalAfter, color);
  const deliveredMate = evalAfter.type === 'mate' && evalAfter.value === 0;
  if (ctx) {
    if (
      ctx.isSacrifice &&
      !ctx.onlyMove &&
      (ctx.isBest || loss <= BRILLIANT_RULES.maxLoss) &&
      after >= BRILLIANT_RULES.minWinAfter &&
      before <= BRILLIANT_RULES.maxWinBefore
    ) {
      return 'brilliant';
    }
    if (ctx.onlyMove || ctx.isBest || deliveredMate || loss <= LOSS_THRESHOLDS.best) return 'best';
  }
  if (loss <= LOSS_THRESHOLDS.excellent) return 'excellent';
  if (loss <= LOSS_THRESHOLDS.good) return 'good';
  if (loss <= LOSS_THRESHOLDS.inaccuracy) return 'inaccuracy';
  if (loss <= LOSS_THRESHOLDS.mistake) return 'mistake';
  return 'blunder';
}

/** Пять бейджей интерфейса; имена совпадают с токенами `--rate-*`. */
export type MoveRate = 'brilliant' | 'great' | 'good' | 'mistake' | 'blunder';
export type BadgeMark = '!!' | '!' | '✓' | '?' | '??';
export interface MoveBadge {
  mark: BadgeMark;
  label: string;
  rate: MoveRate;
}

const BRILLIANT: MoveBadge = { mark: '!!', label: 'Блестящий', rate: 'brilliant' };
const GREAT: MoveBadge = { mark: '!', label: 'Отличный', rate: 'great' };
const GOOD: MoveBadge = { mark: '✓', label: 'Хороший', rate: 'good' };
const MISTAKE: MoveBadge = { mark: '?', label: 'Ошибка', rate: 'mistake' };
const BLUNDER: MoveBadge = { mark: '??', label: 'Зевок', rate: 'blunder' };

/** Класс хода → бейдж (11 классов по контракту v0.7; финальные иконки и токены — CHE-97). */
export const MOVE_BADGE: Readonly<Record<MoveClass, MoveBadge>> = {
  brilliant: BRILLIANT,
  great: GREAT,
  best: GREAT,
  excellent: GREAT,
  good: GOOD,
  book: GOOD,
  inaccuracy: GOOD,
  mistake: MISTAKE,
  miss: MISTAKE,
  blunder: BLUNDER,
  forced: GOOD,
};

export const MOVE_RATES: readonly MoveRate[] = ['brilliant', 'great', 'good', 'mistake', 'blunder'];

/** Точность одного хода по потере win% (Q7), 0..100. */
export function moveAccuracy(loss: number): number {
  const a = 103.1668 * Math.exp(-0.04354 * Math.max(0, loss)) - 3.1669;
  return Math.max(0, Math.min(100, a));
}

/**
 * Точность стороны: среднее арифметического и гармонического средних точностей её ходов,
 * округление до 0.1. В гармоническом среднем ход считается не ниже 1 (иначе один зевок
 * с точностью 0 обнуляет всё). Нет ходов — 100.
 */
export function sideAccuracy(moveAccuracies: readonly number[]): number {
  const n = moveAccuracies.length;
  if (n === 0) return 100;
  const arith = moveAccuracies.reduce((s, a) => s + a, 0) / n;
  const harm = n / moveAccuracies.reduce((s, a) => s + 1 / Math.max(1, a), 0);
  return Math.round(((arith + harm) / 2) * 10) / 10;
}
