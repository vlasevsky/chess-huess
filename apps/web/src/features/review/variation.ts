// Свой вариант в разборе (CHE-255): игрок ходит за обе стороны от любой позиции разбора.
// Вариант живёт только здесь: партия, её оценки и место разбора (`reviewStore.cursor`) не меняются.
import {
  classifyPlayed,
  createEngine,
  createGame,
  DEFAULT_MULTI_PV,
  detectOpening,
  moveLoss,
  REVIEW_DEPTH,
  type ChessGame,
  type Engine,
  type EvaluateResult,
  type PlayedMove,
} from '@chess/chess-core';
import type { Color, EndReason, Eval, FEN, MoveClass, SAN, UCI } from '@chess/contract';
import { create } from 'zustand';
import { boardPly, type ReviewContext, type ReviewCursor } from './cursor';
import { analysisAt, type NavTarget } from './model';

/** Движок молчит дольше — оценки нет, следующий ход или шаг пробует снова. */
export const VARIATION_TIMEOUT_MS = 8_000;

/** Позиция, с которой начался вариант. */
export interface VariationBase {
  initialFen: FEN;
  /** Все ходы до варианта от начала партии: по ним считаются повторения и дебют. */
  line: { uci: UCI; san: SAN }[];
  fen: FEN;
  /** Оценка позиции из разбора партии; null — её нет. */
  eval: Eval | null;
  /** Потеря EP на последнем ходе партии: без неё не отличить «Промах». */
  prevLoss?: number;
}

export interface VariationMove extends PlayedMove {
  fenAfter: FEN;
  /** «3.» у белых, «3…» у чёрных. */
  no: string;
  isBook: boolean;
  /** Мат, пат или ничья после этого хода. */
  end: EndReason | null;
}

interface VariationState {
  /** null — варианта нет. */
  base: VariationBase | null;
  moves: VariationMove[];
  /** Сколько ходов варианта стоит на доске. */
  step: number;
  evals: Readonly<Record<FEN, EvaluateResult>>;
  /** Движок не ответил: у ходов без оценки значка не будет. */
  failed: boolean;
  /** Взяли фигуру: заранее считаем позицию, с которой она пойдёт. */
  warm: (fen: FEN) => void;
  /** Ход варианта; первый начинает вариант от `from`. Нелегальный — ничего. */
  play: (from: VariationBase, uci: UCI) => void;
  go: (where: NavTarget) => void;
  goTo: (step: number) => void;
  close: () => void;
  /** Закрыть вместе с движком: разбор закрыт. */
  dispose: () => void;
}

/** Место разбора как начало варианта: ход партии или шаг линии движка. */
export function variationBase(
  ctx: ReviewContext & { cursor: ReviewCursor; previewLine: { basePly: number; moves: { uci: UCI; san: SAN }[]; step: number } | null },
): VariationBase | null {
  const { game, analysis, cursor, previewLine } = ctx;
  if (!game) return null;
  const ply = previewLine ? previewLine.basePly : boardPly(cursor);
  const extra = previewLine ? previewLine.moves.slice(0, previewLine.step) : [];
  const line = [...game.plies.slice(0, ply), ...extra].map(({ uci, san }) => ({ uci, san }));
  const base = { initialFen: game.initialFen, line };
  const last = extra.length === 0 && ply > 0 ? analysisAt(analysis, ply) : undefined;
  return {
    ...base,
    fen: extra.length > 0 ? rulesAt(base).fen() : (game.plies[ply - 1]?.fenAfter ?? game.initialFen),
    eval: extra.length > 0 ? null : (last?.evalAfter ?? (ply === 0 ? analysisAt(analysis, 1)?.evalBefore : null) ?? null),
    prevLoss: last && moveLoss(last.evalBefore, last.evalAfter, game.plies[ply - 1]!.color).loss / 100,
  };
}

type Line = Pick<VariationBase, 'initialFen' | 'line'>;

/** Ходы до варианта и сам вариант с начала партии: правила в последней позиции и позиции после каждого хода. */
function replay(base: Line, moves: readonly { uci: UCI }[]): { rules: ChessGame; fens: FEN[] } {
  const rules = createGame(base.initialFen);
  const fens = [...base.line, ...moves].map((m) => {
    rules.move(m.uci);
    return rules.fen();
  });
  return { rules, fens };
}

/** Правила в позиции варианта вместе с историей: троекратное повторение считается с начала партии. */
export function rulesAt(base: Line, moves: readonly { uci: UCI }[] = []): ChessGame {
  return replay(base, moves).rules;
}

/** Оценка позиции после `step` ходов варианта; undefined — ещё не готова. Конец партии движок не считает. */
function resultAt({ base, moves, evals }: Pick<VariationState, 'base' | 'moves' | 'evals'>, step: number): EvaluateResult | undefined {
  const move = moves[step - 1];
  if (move?.end) return { eval: move.end === 'checkmate' ? { type: 'mate', value: 0 } : { type: 'cp', value: 0 }, lines: [] };
  const fen = move?.fenAfter ?? base?.fen;
  return fen === undefined ? undefined : evals[fen];
}

/** Оценка для шкалы; null — движок считает. */
export function variationEval(s: Pick<VariationState, 'base' | 'moves' | 'evals'>, step: number): Eval | null {
  return resultAt(s, step)?.eval ?? (step === 0 ? (s.base?.eval ?? null) : null);
}

/** Классы ходов варианта по правилам разбора; null — движок ещё не посчитал. */
export function variationClasses(s: Pick<VariationState, 'base' | 'moves' | 'evals'>): (MoveClass | null)[] {
  const { base, moves } = s;
  if (!base) return [];
  return moves.map((m, i) => {
    const before = resultAt(s, i);
    const after = resultAt(s, i + 1);
    const earlier = i > 0 ? resultAt(s, i - 1) : undefined;
    if (!before || !after || (i > 0 && !earlier)) return null;
    const prevOpponentLoss = earlier ? moveLoss(earlier.eval, before.eval, moves[i - 1]!.color).loss / 100 : base.prevLoss;
    return classifyPlayed(m, before, after, { prev: moves[i - 1] ?? base.line.at(-1), isBook: m.isBook, prevOpponentLoss });
  });
}

let engineFactory: () => Engine = createEngine;
let engine: Engine | null = null;
/** Идущий расчёт: движок считает одну позицию за раз. */
let running: AbortController | null = null;
let warmFen: FEN | null = null;

/** Подменить движок (тесты). */
export function setVariationEngineFactory(factory: (() => Engine) | null) {
  engineFactory = factory ?? createEngine;
}

function stopEngine() {
  engine?.dispose();
  engine = null;
}

const none = { base: null, moves: [], step: 0, failed: false };

export const useVariation = create<VariationState>((set, get) => {
  /**
   * Следующая позиция без оценки: сначала та, что на доске, потом назад к началу варианта, потом впереди.
   * Прерванный расчёт сюда вернётся сам, поэтому без значка не останется ни один ход.
   */
  const nextFen = (): FEN | undefined => {
    const { base, moves, step, evals } = get();
    if (!base) return warmFen !== null && !evals[warmFen] ? warmFen : undefined;
    const steps = [...moves.keys(), moves.length];
    const missing = [...steps.slice(0, step + 1).reverse(), ...steps.slice(step + 1)].find((i) => !resultAt(get(), i));
    return missing === undefined ? undefined : (moves[missing - 1]?.fenAfter ?? base.fen);
  };

  const pump = () => {
    if (running || get().failed) return;
    const fen = nextFen();
    if (fen === undefined) return;
    const mine = new AbortController();
    running = mine;
    const timer = setTimeout(() => fail(new Error('Свой вариант: движок не ответил')), VARIATION_TIMEOUT_MS);
    const settle = () => {
      clearTimeout(timer);
      if (running === mine) running = null;
    };
    const fail = (e: unknown) => {
      if (mine.signal.aborted) return settle();
      mine.abort();
      settle();
      console.error('Не удалось оценить вариант', e);
      stopEngine(); // следующая попытка — на новом движке
      set({ failed: true });
    };
    engine ??= engineFactory();
    engine.evaluate(fen, { depth: REVIEW_DEPTH, multiPv: DEFAULT_MULTI_PV, signal: mine.signal }).then((r) => {
      if (mine.signal.aborted) return settle();
      settle();
      set({ evals: { ...get().evals, [fen]: r } });
      pump();
    }, fail);
  };

  const interrupt = () => {
    running?.abort();
    running = null;
  };

  return {
    ...none,
    evals: {},

    warm: (fen) => {
      warmFen = fen;
      set({ failed: false });
      pump();
    },
    play: (from, uci) => {
      const base = get().base ?? from;
      const { step } = get();
      const same = get().moves[step];
      if (same?.uci === uci) return get().goTo(step + 1); // тот же ход: продолжение остаётся
      const kept = get().moves.slice(0, step);
      const { rules, fens } = replay(base, kept);
      const fenBefore = rules.fen();
      const color: Color = rules.turn();
      const legalCount = rules.legalMoves().length;
      const made = rules.move(uci);
      if (!made) return;
      fens.push(rules.fen());
      const status = rules.status();
      const move: VariationMove = {
        color,
        uci: made.uci,
        san: made.san,
        fenBefore,
        fenAfter: rules.fen(),
        legalCount,
        no: `${fenBefore.split(' ')[5] ?? '1'}${color === 'w' ? '.' : '…'}`,
        isBook: detectOpening(fens).bookPlies === fens.length,
        end: status.over ? status.reason : null,
      };
      set({ base, moves: [...kept, move], step: step + 1, failed: false });
      interrupt();
      pump();
    },
    go: (where) => {
      const { step, moves } = get();
      get().goTo(where === 'first' ? 0 : where === 'last' ? moves.length : step + (where === 'next' ? 1 : -1));
    },
    goTo: (step) => {
      const { base, moves } = get();
      if (!base) return;
      set({ step: Math.max(0, Math.min(moves.length, step)), failed: false });
      pump();
    },
    close: () => {
      warmFen = null;
      interrupt();
      if (get().base) set(none);
    },
    dispose: () => {
      get().close();
      stopEngine();
      set({ ...none, evals: {} });
    },
  };
});
