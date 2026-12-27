// Где стоит разбор: ход и шаг (CHE-253). Чистые функции, без React.
// Место разбора — это один `ReviewCursor`: его можно запомнить и вернуть через `reviewStore.goTo`.
import type { Analysis, Color, MoveClass } from '@chess/contract';
import { analysisAt, plyVerdict, punishmentOf, replyAnalysisAfter, type NavTarget, type ReviewGame } from './model';

/**
 * Шаг показа хода. `played` — сделанный ход, он есть всегда. Остальные — только у своей ошибки:
 * `before` — позиция до неё, `punish` — ответ соперника, `better` — как надо было.
 */
export type ReviewStep = 'before' | 'played' | 'punish' | 'better';

export interface ReviewCursor {
  /** 0 — начальная позиция, N — N-й полуход. */
  ply: number;
  step: ReviewStep;
}

/** Что определяет шаги: партия, оценки и кто смотрит (null — зритель, своих ошибок нет). */
export interface ReviewContext {
  game: ReviewGame | null;
  analysis: Analysis | null;
  viewer: Color | null;
}

export const START_CURSOR: ReviewCursor = { ply: 0, step: 'played' };

const SINGLE: readonly ReviewStep[] = ['played'];
/** Неточность — не ошибка: её показываем одним экраном. */
const OWN_ERRORS: ReadonlySet<MoveClass> = new Set(['mistake', 'miss', 'blunder']);

/** Свои ошибки, промахи и зевки по порядку ходов. */
export function ownErrors({ game, analysis, viewer }: ReviewContext): number[] {
  if (!game || !viewer) return [];
  return game.plies
    .filter((p) => p.color === viewer && OWN_ERRORS.has(analysisAt(analysis, p.ply)?.classification ?? 'good'))
    .map((p) => p.ply);
}

/** Ошибки для повтора в разборе: свои (если смотрим за сторону) или все в партии (для зрителя). */
export function reviewErrors(ctx: ReviewContext): number[] {
  if (!ctx.game) return [];
  if (ctx.viewer) return ownErrors(ctx);
  return ctx.game.plies
    .filter((p) => OWN_ERRORS.has(analysisAt(ctx.analysis, p.ply)?.classification ?? 'good'))
    .map((p) => p.ply);
}

/** Шаги полухода `ply` по порядку. */
export function stepsAt(ctx: ReviewContext, ply: number): readonly ReviewStep[] {
  const p = ctx.game?.plies[ply - 1];
  const a = analysisAt(ctx.analysis, ply);
  if (!p || !a || p.color !== ctx.viewer || !OWN_ERRORS.has(a.classification)) return SINGLE;
  if (!plyVerdict(p, a)?.bestSan) return SINGLE; // движок не назвал лучший ход
  const punishment = punishmentOf(p, a, replyAnalysisAfter(ctx.analysis, ply));
  // После промаха тихий ответ — просто следующий ход, а не наказание.
  const used = punishment !== null && !(a.classification === 'miss' && punishment.kind === 'quiet');
  return used ? ['before', 'played', 'punish', 'better'] : ['before', 'played', 'better'];
}

/** Сколько полуходов сыграно на доске: до ошибки и «как надо было» — позиция перед ходом. */
export function boardPly({ ply, step }: ReviewCursor): number {
  return step === 'before' || step === 'better' ? Math.max(0, ply - 1) : ply;
}

/** Соседнее место разбора; на краю партии — то же самое. */
export function moveCursor(ctx: ReviewContext, cur: ReviewCursor, where: NavTarget): ReviewCursor {
  const total = ctx.game?.plies.length ?? 0;
  if (where === 'first') return START_CURSOR;
  if (where === 'last') return { ply: total, step: 'played' };
  const steps = stepsAt(ctx, cur.ply);
  const delta = where === 'next' ? 1 : -1;
  const step = steps[steps.indexOf(cur.step) + delta];
  if (step) return { ply: cur.ply, step };
  const ply = cur.ply + delta;
  if (ply < 0 || ply > total) return cur;
  return { ply, step: stepsAt(ctx, ply).at(where === 'next' ? 0 : -1)! };
}

export function atEnd(ctx: ReviewContext, cur: ReviewCursor): boolean {
  return moveCursor(ctx, cur, 'next') === cur;
}

/** Следующая своя ошибка после текущего хода: её номер для «К моей ошибке (1/3)»; null — больше нет. */
export function nextOwnError(ctx: ReviewContext, cur: ReviewCursor): { ply: number; index: number; total: number } | null {
  const errors = ownErrors(ctx);
  const i = errors.findIndex((ply) => ply > cur.ply);
  return i < 0 ? null : { ply: errors[i]!, index: i + 1, total: errors.length };
}
