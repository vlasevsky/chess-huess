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
import type { Analysis, Color } from '@chess/contract';
import { create } from 'zustand';
import { navigate, type NavTarget, type ReviewGame } from './model';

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
  /** Выбранная позиция: 0 — начальная, N — после N-го полухода. */
  ply: number;
  /** Модалка карточки открыта. */
  shareOpen: boolean;
  /** Режим пошагового прохода по ключевым моментам (CHE-134). */
  keyMode: boolean;
  /** Активная вкладка панели разбора: сначала сводка, затем пошаговый разбор по ходам. */
  tab: 'summary' | 'moves';

  /** Партия закончилась: запомнить и сразу начать разбор в фоне. Та же партия — ничего. */
  prepare: (game: ReviewGame) => void;
  retry: () => void;
  /** «Разобрать партию»: открыть разбор на последнем ходе. */
  openReview: () => void;
  /** Уход с экрана, новая партия: отменить разбор и забыть партию. */
  reset: () => void;
  go: (where: NavTarget) => void;
  setPly: (ply: number) => void;
  setTab: (tab: 'summary' | 'moves') => void;
  /** «Начать разбор» из сводки: открыть «По ходам» сразу на первом ходе. */
  startReview: () => void;
  setShareOpen: (open: boolean) => void;
  enterKeyMoments: () => void;
  stepKeyMoment: (delta: -1 | 1) => void;
  exitKeyMoments: () => void;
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
  ply: 0,
  shareOpen: false,
  keyMode: false,
  tab: 'summary' as 'summary' | 'moves',
};

let running: AbortController | null = null;

export const useReviewStore = create<ReviewState>((set, get) => {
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

    prepare: (game) => {
      if (get().game?.key === game.key) return;
      set({ ...empty, game, ply: game.plies.length });
      run(game);
    },
    retry: () => {
      const { game, status } = get();
      if (game && status === 'error') run(game);
    },
    openReview: () => {
      const { game } = get();
      if (game) set({ open: true, ply: game.plies.length, shareOpen: false, tab: 'summary' });
    },
    reset: () => {
      running?.abort();
      running = null;
      set(empty);
    },
    go: (where) => {
      const { game, ply, moments } = get();
      if (!game) return;
      const next = navigate(ply, game.plies.length, where);
      const stillKey = get().keyMode && moments.some((m) => m.ply === next);
      set({ ply: next, keyMode: stillKey, tab: 'moves' });
    },
    setPly: (ply) => {
      const { game, moments } = get();
      if (!game) return;
      const clamped = Math.max(0, Math.min(game.plies.length, ply));
      const stillKey = get().keyMode && moments.some((m) => m.ply === clamped);
      set({ ply: clamped, keyMode: stillKey, tab: 'moves' });
    },
    setTab: (tab) => set({ tab }),
    startReview: () => {
      const { game } = get();
      if (!game) return;
      set({ tab: 'moves', keyMode: false, ply: game.plies.length > 0 ? 1 : 0 });
    },
    setShareOpen: (shareOpen) => set({ shareOpen }),
    enterKeyMoments: () => {
      const { moments } = get();
      if (moments.length === 0) {
        set({ tab: 'moves', keyMode: false });
        return;
      }
      set({ keyMode: true, ply: moments[0]!.ply, tab: 'moves' });
    },
    stepKeyMoment: (delta) => {
      const { moments, ply } = get();
      if (moments.length === 0) return;
      const idx = moments.findIndex((m) => m.ply === ply);
      const nextIdx = idx < 0 ? 0 : idx + delta;
      if (nextIdx >= moments.length) {
        set({ keyMode: false });
        return;
      }
      if (nextIdx < 0) return;
      set({ keyMode: true, ply: moments[nextIdx]!.ply });
    },
    exitKeyMoments: () => set({ keyMode: false }),
  };
});
