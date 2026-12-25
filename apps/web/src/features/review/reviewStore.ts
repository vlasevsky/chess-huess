import {
  analyzeGame,
  evalCurve,
  keyMoments,
  REVIEW_DEPTH,
  summarizeGame,
  type AnalyzeOptions,
  type KeyMoment,
  type SideSummary,
} from '@chess/chess-core';
import type { Analysis, Color, UCI } from '@chess/contract';
import { create } from 'zustand';
import { atEnd, boardPly, moveCursor, nextOwnError, reviewErrors, START_CURSOR, stepsAt, type ReviewCursor } from './cursor';
import type { NavTarget, ReviewGame } from './model';
import { useReviewRetry } from './retry';
import { useVariation, variationBase } from './variation';

/** idle — нечего разбирать; loading — движок считает; done — готово; error — движок упал. */
export type ReviewStatus = 'idle' | 'loading' | 'done' | 'error';

type Analyzer = (pgn: string, opts: AnalyzeOptions) => Promise<Analysis>;

let analyzer: Analyzer = analyzeGame;

/** Подменить разбор (тесты): по умолчанию `analyzeGame` из chess-core со своим движком. */
export function setReviewAnalyzer(next: Analyzer | null) {
  analyzer = next ?? analyzeGame;
}

export interface ReviewState {
  game: ReviewGame | null;
  status: ReviewStatus;
  /** Разобрано полуходов из `total` (onProgress). */
  done: number;
  total: number;
  analysis: Analysis | null;
  summary: Record<Color, SideSummary> | null;
  curve: number[];
  moments: KeyMoment[];
  /** Экран разбора открыт (панель разбора вместо панели партии). */
  open: boolean;
  /** Где стоит разбор: ход и шаг. Другого состояния навигации нет; запомнить и вернуться — `goTo`. */
  cursor: ReviewCursor;
  /** Чьими глазами смотрят: у этой стороны ошибки идут по шагам. null — зритель. */
  viewer: Color | null;
  /** Модалка карточки открыта. */
  shareOpen: boolean;
  /** Активная вкладка панели разбора: сначала сводка, затем пошаговый разбор по ходам. */
  tab: 'summary' | 'moves';
  /** Линейный проход разбора завершён на последнем шаге (CHE-292). */
  completed: boolean;
  /** Полуходы ошибок, которые игрок уже просмотрел в этом разборе (CHE-292). */
  visitedErrors: number[];
  /** Проигрывание линии продолжения («Показать продолжение» на ошибке). */
  previewLine: { basePly: number; moves: { uci: string; san: string }[]; step: number } | null;

  /** Партия закончилась: запомнить и сразу начать разбор в фоне. Та же партия — ничего. */
  prepare: (game: ReviewGame) => void;
  retry: () => void;
  /** «Разобрать партию»: открыть разбор на последнем ходе. */
  openReview: () => void;
  /** «Назад» из разбора (телефон): вернуться к итогу партии. Разбор не теряется. */
  closeReview: () => void;
  /** Уход с экрана, новая партия: отменить разбор и забыть партию. */
  reset: () => void;
  setViewer: (viewer: Color | null) => void;
  /** «Дальше» и «Назад»: на соседний шаг, а после последнего шага — на соседний ход. В своём варианте — по его ходам. */
  go: (where: NavTarget) => void;
  /** Поставить разбор ровно на это место. */
  goTo: (cursor: ReviewCursor) => void;
  /** Клик по ходу, графику или карточке: сделанный ход. */
  setPly: (ply: number) => void;
  setTab: (tab: 'summary' | 'moves') => void;
  /** «Начать разбор» из сводки: с начальной позиции (CHE-253). */
  startReview: () => void;
  /** Явно завершить линейный проход на последнем шаге (CHE-292). */
  finishReview: () => void;
  /** «К ошибкам» после завершения разбора: первая подходящая позиция (CHE-292). */
  toFirstError: () => void;
  /** «К моей ошибке»: первый шаг следующей своей ошибки. */
  toOwnError: () => void;
  /** Показать линию движка от позиции, которая сейчас на доске разбора. */
  startPreviewLine: (moves: { uci: string; san: string }[]) => void;
  stepPreviewLine: (delta: -1 | 1) => void;
  stopPreviewLine: () => void;
  /** Ход на доске: начать свой вариант с этого места или продолжить его (CHE-255). */
  playVariation: (uci: UCI) => void;
  /** «Вернуться к разбору»: ход, шаг, линия движка и вкладка — те, с которых начался вариант. */
  stopVariation: () => void;
  setShareOpen: (open: boolean) => void;
}

const empty = {
  game: null,
  status: 'idle' as ReviewStatus,
  done: 0,
  total: 0,
  analysis: null,
  summary: null,
  curve: [] as number[],
  moments: [] as KeyMoment[],
  open: false,
  cursor: START_CURSOR,
  shareOpen: false,
  tab: 'summary' as 'summary' | 'moves',
  completed: false,
  visitedErrors: [] as number[],
  previewLine: null as { basePly: number; moves: { uci: string; san: string }[]; step: number } | null,
};

let running: AbortController | null = null;
/** Вкладка и флаг завершения, с которых начался пробный вариант. */
let variationTab: ReviewState['tab'] = 'moves';
let variationCompleted = false;

/** Место в конце партии. */
const endOf = (game: ReviewGame): ReviewCursor => ({ ply: game.plies.length, step: 'played' });

export const useReviewStore = create<ReviewState>((set, get) => {
  /** Любой переход по разбору идёт через эту функцию: свой вариант, линия движка и «Найти лучший ход» закрываются. */
  const jump = (cursor: ReviewCursor) => {
    useVariation.getState().close();
    useReviewRetry.getState().close();
    const s = get();
    const errs = reviewErrors(s);
    const visitedErrors =
      cursor.ply > 0 && errs.includes(cursor.ply) && !s.visitedErrors.includes(cursor.ply)
        ? [...s.visitedErrors, cursor.ply]
        : s.visitedErrors;
    set({ cursor, tab: 'moves', completed: false, visitedErrors, previewLine: null });
  };

  const run = (game: ReviewGame) => {
    running?.abort();
    const ac = new AbortController();
    running = ac;
    set({ status: 'loading', done: 0, total: game.plies.length, analysis: null, summary: null, curve: [], moments: [] });
    analyzer(game.pgn, {
      depth: REVIEW_DEPTH,
      signal: ac.signal,
      gameId: game.key,
      onProgress: (done, total) => {
        if (!ac.signal.aborted) set({ done, total });
      },
    })
      .then((analysis) => {
        if (ac.signal.aborted) return;
        set({
          status: 'done',
          done: analysis.moves.length,
          analysis,
          summary: summarizeGame(analysis, game.pgn),
          curve: evalCurve(analysis),
          moments: keyMoments(analysis),
        });
      })
      .catch((e: unknown) => {
        if (ac.signal.aborted) return;
        console.error('Разбор партии не удался', e);
        set({ status: 'error' });
      })
      .finally(() => {
        if (running === ac) running = null;
      });
  };

  return {
    ...empty,
    viewer: null,

    prepare: (game) => {
      if (get().game?.key === game.key) return;
      useReviewRetry.getState().close();
      useVariation.getState().dispose();
      set({ ...empty, game, cursor: endOf(game) });
      run(game);
    },
    retry: () => {
      const { game, status } = get();
      if (game && status === 'error') run(game);
    },
    openReview: () => {
      const { game } = get();
      if (!game) return;
      jump(endOf(game));
      set({ open: true, shareOpen: false, tab: 'summary' });
    },
    closeReview: () => {
      const { game } = get();
      if (!game) return;
      jump(endOf(game));
      useVariation.getState().dispose();
      set({ open: false, shareOpen: false });
    },
    reset: () => {
      running?.abort();
      running = null;
      useReviewRetry.getState().close();
      useVariation.getState().dispose();
      set(empty);
    },
    setViewer: (viewer) => set({ viewer }),
    go: (where) => {
      if (useVariation.getState().base) return useVariation.getState().go(where);
      const s = get();
      if (!s.game) return;
      if (where === 'next' && atEnd(s, s.cursor)) {
        if (!s.completed) set({ completed: true, previewLine: null });
        return;
      }
      jump(moveCursor(s, s.cursor, where));
    },
    goTo: (cursor) => {
      if (get().game) jump(cursor);
    },
    setPly: (ply) => {
      const { game } = get();
      if (game) jump({ ply: Math.max(0, Math.min(game.plies.length, ply)), step: 'played' });
    },
    setTab: (tab) => {
      useReviewRetry.getState().close();
      useVariation.getState().close();
      set({ tab, completed: false, previewLine: null });
    },
    startReview: () => {
      if (get().game) jump(START_CURSOR);
    },
    finishReview: () => {
      if (!get().game) return;
      useReviewRetry.getState().close();
      useVariation.getState().close();
      set({ completed: true, tab: 'moves', previewLine: null });
    },
    toFirstError: () => {
      const s = get();
      const first = reviewErrors(s)[0];
      if (first !== undefined) jump({ ply: first, step: stepsAt(s, first)[0]! });
    },
    toOwnError: () => {
      const next = nextOwnError(get(), get().cursor);
      if (next) jump({ ply: next.ply, step: stepsAt(get(), next.ply)[0]! });
    },
    startPreviewLine: (moves) => {
      if (moves.length === 0) return;
      set({ previewLine: { basePly: boardPly(get().cursor), moves, step: 1 } });
    },
    stepPreviewLine: (delta) => {
      const { previewLine } = get();
      if (!previewLine) return;
      const next = Math.max(0, Math.min(previewLine.moves.length, previewLine.step + delta));
      set({ previewLine: { ...previewLine, step: next } });
    },
    stopPreviewLine: () => set({ previewLine: null }),
    playVariation: (uci) => {
      const from = variationBase(get());
      if (!from) return;
      const started = useVariation.getState().base !== null;
      useVariation.getState().play(from, uci);
      if (started || !useVariation.getState().base) return;
      variationTab = get().tab;
      variationCompleted = get().completed;
      set({ tab: 'moves' });
    },
    stopVariation: () => {
      useVariation.getState().close();
      set({ tab: variationTab, completed: variationCompleted });
    },
    setShareOpen: (shareOpen) => set({ shareOpen }),
  };
});
