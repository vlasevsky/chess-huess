// Разбор партии движком (контракт §5, CHE-41).
import type { Analysis, Color, Eval, FEN, MoveAnalysis, MoveClass, SAN, UCI, UUID } from '@chess/contract';
import { createEngine, ENGINE_NAME, type Engine, type EvaluateResult } from '../engine/engine';
import { classifyMove, moveAccuracy, moveLoss, sideAccuracy } from './classify';
import { detectOpening } from './openings';
import { replayPgn } from './replay';
import { isSacrifice } from './sacrifice';
import { winPercentFor } from './win';

/** Глубина Game Review по умолчанию (Q11). */
export const REVIEW_DEPTH = 12;
/** Число линий MultiPV по умолчанию (CHE-93/CHE-94: 2 линии для `great` и `miss`). */
export const DEFAULT_MULTI_PV = 2;

export interface AnalyzeOptions {
  /** Глубина расчёта каждой позиции. Для Game Review — `REVIEW_DEPTH`. */
  depth: number;
  /** Число линий MultiPV; по умолчанию `DEFAULT_MULTI_PV` (2). */
  multiPv?: number;
  /** Прогресс: `ply` разобранных полуходов из `total`. */
  onProgress?: (ply: number, total: number) => void;
  /** Свой движок (переиспользование, тесты). Без него создаётся и закрывается свой. */
  engine?: Engine;
  /** Отмена: промис отклоняется с `signal.reason`. */
  signal?: AbortSignal;
  /** `Analysis.gameId`; по умолчанию `''`. */
  gameId?: UUID;
}

/** Главная линия, которую кладём в `MoveAnalysis.bestLine`. */
const BEST_LINE_MAX = 8;

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('Разбор отменён', 'AbortError');
  }
}

/** Сделанный ход: что о нём нужно знать, чтобы дать ему класс. */
export interface PlayedMove {
  color: Color;
  san: SAN;
  uci: UCI;
  fenBefore: FEN;
  /** Сколько легальных ходов было в позиции до хода. */
  legalCount: number;
}

/**
 * Класс хода по оценкам двух позиций (`multiPv: 2`), до него и после. Одни правила у разбора партии
 * и у своего варианта в разборе (CHE-255).
 */
export function classifyPlayed(
  m: PlayedMove,
  before: EvaluateResult,
  after: EvaluateResult,
  ctx: { prev?: Pick<PlayedMove, 'san' | 'uci'>; isBook?: boolean; prevOpponentLoss?: number } = {},
): MoveClass {
  const { prev } = ctx;
  const secondEval = before.lineEvals?.[1];
  return classifyMove(before.eval, after.eval, m.color, {
    isBest: before.lines[0]?.[0] === m.uci,
    legalMoveCount: m.legalCount,
    onlyMove: m.legalCount === 1,
    isBook: ctx.isBook,
    isSacrifice: m.legalCount > 1 && isSacrifice(m.fenBefore, m.uci, after.lines[0] ?? []),
    secondBestEp: secondEval ? winPercentFor(secondEval, m.color, m.color) / 100 : undefined,
    isRecapture: prev !== undefined && prev.san.includes('x') && m.san.includes('x') && prev.uci.slice(2, 4) === m.uci.slice(2, 4),
    prevOpponentLoss: ctx.prevOpponentLoss,
  });
}

/**
 * Разбор партии: одна оценка `evaluate(fen, { depth, multiPv })` на каждую позицию
 * (N ходов → N + 1 позиция) по порядку от начальной, затем класс и точность каждого хода.
 * Детерминирован (контракт §5): только `go depth`, движок `Threads=1` с фиксированным `Hash`,
 * перед первой позицией — `ucinewgame`.
 */
export async function analyzeGame(pgn: string, opts: AnalyzeOptions): Promise<Analysis> {
  const { depth, multiPv = DEFAULT_MULTI_PV, onProgress, signal } = opts;
  const replay = replayPgn(pgn);
  const total = replay.moves.length;
  throwIfAborted(signal);
  const engine = opts.engine ?? createEngine();
  const own = !opts.engine;
  try {
    const fens = [replay.initialFen, ...replay.moves.map((m) => m.fenAfter)];
    const evals: EvaluateResult[] = [];
    for (let i = 0; i < fens.length; i++) {
      throwIfAborted(signal);
      // Первая позиция — с `ucinewgame`: чистый хеш и для своего, и для чужого движка (контракт §5).
      evals.push(await engine.evaluate(fens[i]!, { depth, multiPv, signal, newGame: i === 0 }));
      if (i > 0) onProgress?.(i, total);
    }

    const { opening, bookPlies } = detectOpening(replay.moves.map((m) => m.fenAfter));
    const acc: Record<'w' | 'b', number[]> = { w: [], b: [] };
    let prevLossEp: number | undefined;
    const moves: MoveAnalysis[] = replay.moves.map((m, i) => {
      const before = evals[i]!;
      const after = evals[i + 1]!;
      const line: UCI[] = before.lines[0] ?? [];
      const evalBefore: Eval = before.eval;
      const evalAfter: Eval = after.eval;
      const lossInfo = moveLoss(evalBefore, evalAfter, m.color);
      const classification = classifyPlayed(m, before, after, {
        prev: replay.moves[i - 1],
        isBook: i < bookPlies,
        prevOpponentLoss: prevLossEp,
      });
      prevLossEp = lossInfo.loss / 100;
      if (classification !== 'book' && classification !== 'forced') {
        acc[m.color].push(moveAccuracy(lossInfo.loss));
      }
      return {
        ply: m.ply,
        evalBefore,
        evalAfter,
        bestMove: line[0] ?? '',
        bestLine: line.slice(0, BEST_LINE_MAX),
        classification,
      };
    });

    const finalLine = (evals.at(-1)?.lines[0] ?? []).slice(0, BEST_LINE_MAX);

    return {
      gameId: opts.gameId ?? '',
      engine: ENGINE_NAME,
      depth,
      moves,
      accuracy: {
        w: acc.w.length > 0 ? sideAccuracy(acc.w) : 0,
        b: acc.b.length > 0 ? sideAccuracy(acc.b) : 0,
      },
      ...(opening ? { opening } : {}),
      ...(finalLine.length > 0 ? { finalBestLine: finalLine } : {}),
      createdAt: new Date().toISOString(),
    };
  } finally {
    if (own) engine.dispose();
  }
}
