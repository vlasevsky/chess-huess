// Классификация хода и точность. Решения CHE-41, Q2–Q7. Пороги — в README пакета.
import type { Color, Eval, MoveClass } from '@chess/contract';
import { other, winPercentFor } from './win';

/** Контекст хода, который считает `analyzeGame` (контракт §5, `MoveContext`, CHE-93/CHE-94). */
export interface MoveContext {
  /** Ход совпал с лучшим ходом движка (`lines[0][0]`). */
  isBest?: boolean;
  /** Реальная жертва по правилу «Блестящего» (`isSacrifice` из этого модуля). */
  isSacrifice?: boolean;
  /** Единственный легальный ход (синоним `legalMoveCount === 1`). */
  onlyMove?: boolean;
  /** Число легальных ходов в позиции (1 → `forced`). */
  legalMoveCount?: number;
  /** Позиция после хода есть в дебютной базе и все ходы до неё тоже `book`. */
  isBook?: boolean;
  /** Ожидаемые очки EP (0..1) второй линии движка со стороны ходящего (для `great`). */
  secondBestEp?: number;
  /** Обратное взятие на клетке предыдущего взятия (запрещает `great`). */
  isRecapture?: boolean;
  /** Потеря EP (0..1) последнего хода соперника (для `miss`). */
  prevOpponentLoss?: number;
}

/** Пороги классификации ходов v2 по ожидаемым очкам EP = win% / 100 (CHE-94, «Классификация ходов»). */
export const CLASS_THRESHOLDS = {
  best: 0.005,
  excellent: 0.02,
  good: 0.05,
  inaccuracy: 0.1,
  mistake: 0.2,
  greatMaxLoss: 0.02,
  greatSecondGap: 0.1,
  greatMaxBefore: 0.95,
  missPrevOpponentLoss: 0.1,
  missMinBefore: 0.7,
  missMinLoss: 0.05,
  missMinAfter: 0.3,
} as const;

/** Верхние границы потери win% ходящего (включительно); оставлено для совместимости с CHE-41. */
export const LOSS_THRESHOLDS = {
  best: CLASS_THRESHOLDS.best * 100,
  excellent: CLASS_THRESHOLDS.excellent * 100,
  good: CLASS_THRESHOLDS.good * 100,
  inaccuracy: CLASS_THRESHOLDS.inaccuracy * 100,
  mistake: CLASS_THRESHOLDS.mistake * 100,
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
 * Класс хода стороны `color` по ожидаемым очкам EP = win% / 100 (CHE-94).
 * Порядок проверки (первое совпадение побеждает):
 * 1. forced → 2. book → 3. brilliant → 4. great → 5. best → 6. miss → 7. пороги (excellent..blunder).
 * Без `ctx` максимум — `excellent`.
 */
export function classifyMove(evalBefore: Eval, evalAfter: Eval, color: Color, ctx?: MoveContext): MoveClass {
  const { before, after, loss } = moveLoss(evalBefore, evalAfter, color);
  const beforeEp = before / 100;
  const afterEp = after / 100;
  const lossEp = loss / 100;
  const deliveredMate = evalAfter.type === 'mate' && evalAfter.value === 0;

  if (ctx) {
    // 1. forced: единственный легальный ход, даже если это мат.
    if (ctx.legalMoveCount === 1 || ctx.onlyMove) return 'forced';
    // 2. book: позиция из дебютной базы и все предыдущие ходы тоже книжные.
    if (ctx.isBook) return 'book';
    // 3. brilliant: реальная жертва (CHE-41 Q4).
    if (
      ctx.isSacrifice &&
      (ctx.isBest || lossEp <= BRILLIANT_RULES.maxLoss / 100) &&
      after >= BRILLIANT_RULES.minWinAfter &&
      before <= BRILLIANT_RULES.maxWinBefore
    ) {
      return 'brilliant';
    }
    // 4. great: единственный хороший ход (второй теряет ≥ 0.10 EP), кроме обратного взятия и уже выигранной позиции.
    if (
      ctx.secondBestEp !== undefined &&
      !ctx.isRecapture &&
      beforeEp < CLASS_THRESHOLDS.greatMaxBefore &&
      (ctx.isBest || lossEp <= CLASS_THRESHOLDS.greatMaxLoss) &&
      ctx.secondBestEp <= beforeEp - CLASS_THRESHOLDS.greatSecondGap
    ) {
      return 'great';
    }
    // 5. best: первая линия движка, мат или потеря ≤ 0.005 EP.
    if (ctx.isBest || deliveredMate || lossEp <= CLASS_THRESHOLDS.best) return 'best';
    // 6. miss: соперник ошибся (≥ 0.10 EP), был выигрыш (≥ 0.70), упущен (< 0.70, потеря ≥ 0.05), но не проигран (≥ 0.30).
    if (
      ctx.prevOpponentLoss !== undefined &&
      ctx.prevOpponentLoss >= CLASS_THRESHOLDS.missPrevOpponentLoss &&
      beforeEp >= CLASS_THRESHOLDS.missMinBefore &&
      afterEp < CLASS_THRESHOLDS.missMinBefore &&
      lossEp >= CLASS_THRESHOLDS.missMinLoss &&
      afterEp >= CLASS_THRESHOLDS.missMinAfter
    ) {
      return 'miss';
    }
  }

  // 7. Пороги потери EP.
  if (lossEp <= CLASS_THRESHOLDS.excellent) return 'excellent';
  if (lossEp <= CLASS_THRESHOLDS.good) return 'good';
  if (lossEp <= CLASS_THRESHOLDS.inaccuracy) return 'inaccuracy';
  if (lossEp <= CLASS_THRESHOLDS.mistake) return 'mistake';
  return 'blunder';
}

/** Пять групп классов для счётчиков; имена совпадают с токенами `--rate-*`. */
export type MoveRate = 'brilliant' | 'great' | 'good' | 'mistake' | 'blunder';
export interface MoveBadge {
  /** Знак текстом — для мест без картинки. */
  mark: string;
  /** Название на экране и для скринридера. */
  label: string;
  /** Название для счётчиков: «Неточности 2». */
  plural: string;
  /** Токен цвета класса из `tokens.css`. */
  color: `--color-class-${MoveClass}`;
  rate: MoveRate;
}

/** Единственный справочник классов хода: подпись, знак и цвет во всех местах приложения (CHE-249). */
export const MOVE_BADGE: Readonly<Record<MoveClass, MoveBadge>> = {
  brilliant: { mark: '!!', label: 'Блестящий', plural: 'Блестящие', color: '--color-class-brilliant', rate: 'brilliant' },
  great: { mark: '!', label: 'Великолепный', plural: 'Великолепные', color: '--color-class-great', rate: 'great' },
  best: { mark: '★', label: 'Лучший', plural: 'Лучшие', color: '--color-class-best', rate: 'great' },
  excellent: { mark: '✓', label: 'Отличный', plural: 'Отличные', color: '--color-class-excellent', rate: 'great' },
  good: { mark: '✓', label: 'Хороший', plural: 'Хорошие', color: '--color-class-good', rate: 'good' },
  book: { mark: '≡', label: 'Книжный', plural: 'Книжные', color: '--color-class-book', rate: 'good' },
  inaccuracy: { mark: '?!', label: 'Неточность', plural: 'Неточности', color: '--color-class-inaccuracy', rate: 'good' },
  mistake: { mark: '?', label: 'Ошибка', plural: 'Ошибки', color: '--color-class-mistake', rate: 'mistake' },
  miss: { mark: '✕', label: 'Промах', plural: 'Промахи', color: '--color-class-miss', rate: 'mistake' },
  blunder: { mark: '??', label: 'Зевок', plural: 'Зевки', color: '--color-class-blunder', rate: 'blunder' },
  forced: { mark: '→', label: 'Вынужденный', plural: 'Вынужденные', color: '--color-class-forced', rate: 'good' },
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
