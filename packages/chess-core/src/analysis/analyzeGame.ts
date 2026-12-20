// Разбор партии движком (контракт §5, CHE-41).
import type { Analysis, Eval, MoveAnalysis, UCI, UUID } from '@chess/contract';
import { createEngine, ENGINE_NAME, type Engine, type EvaluateResult } from '../engine/engine';
import { classifyMove, moveAccuracy, moveLoss, sideAccuracy } from './classify';
import { replayPgn } from './replay';
import { isSacrifice } from './sacrifice';

/** Глубина Game Review по умолчанию (Q11). */
export const REVIEW_DEPTH = 12;

export interface AnalyzeOptions {
  /** Глубина расчёта каждой позиции. Для Game Review — `REVIEW_DEPTH`. */
  depth: number;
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

/**
 * Разбор партии: одна оценка `evaluate(fen, { depth, multiPv: 1 })` на каждую позицию
 * (N ходов → N + 1 позиция) по порядку от начальной, затем класс и точность каждого хода.
 * Детерминирован (контракт §5): только `go depth`, движок `Threads=1` с фиксированным `Hash`,
 * перед первой позицией — `ucinewgame`.
 */
export async function analyzeGame(pgn: string, opts: AnalyzeOptions): Promise<Analysis> {
  const { depth, onProgress, signal } = opts;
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
      evals.push(await engine.evaluate(fens[i]!, { depth, multiPv: 1, signal, newGame: i === 0 }));
      if (i > 0) onProgress?.(i, total);
    }

    const acc: Record<'w' | 'b', number[]> = { w: [], b: [] };
    const moves: MoveAnalysis[] = replay.moves.map((m, i) => {
      const before = evals[i]!;
      const after = evals[i + 1]!;
      const line: UCI[] = before.lines[0] ?? [];
      const bestMove = line[0] ?? '';
      const evalBefore: Eval = before.eval;
      const evalAfter: Eval = after.eval;
      const onlyMove = m.legalCount === 1;
      const classification = classifyMove(evalBefore, evalAfter, m.color, {
        isBest: bestMove === m.uci,
        onlyMove,
        isSacrifice: !onlyMove && isSacrifice(m.fenBefore, m.uci, after.lines[0] ?? []),
      });
      if (classification !== 'book' && classification !== 'forced') {
        acc[m.color].push(moveAccuracy(moveLoss(evalBefore, evalAfter, m.color).loss));
      }
      return {
        ply: m.ply,
        evalBefore,
        evalAfter,
        bestMove,
        bestLine: line.slice(0, BEST_LINE_MAX),
        classification,
      };
    });

    return {
      gameId: opts.gameId ?? '',
      engine: ENGINE_NAME,
      depth,
      moves,
      accuracy: {
        w: acc.w.length > 0 ? sideAccuracy(acc.w) : 0,
        b: acc.b.length > 0 ? sideAccuracy(acc.b) : 0,
      },
      createdAt: new Date().toISOString(),
    };
  } finally {
    if (own) engine.dispose();
  }
}
