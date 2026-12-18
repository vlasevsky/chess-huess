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

  /** Партия закончилась: запомнить и сразу начать разбор в фоне. Та же партия — ничего. */
  prepare: (game: ReviewGame) => void;
  retry: () => void;
  /** «Разобрать партию»: открыть разбор на последнем ходе. */
  openReview: () => void;
  /** Уход с экрана, новая партия: отменить разбор и забыть партию. */
  reset: () => void;
  go: (where: NavTarget) => void;
  setPly: (ply: number) => void;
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
  ply: 0,
  shareOpen: false,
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
      if (game) set({ open: true, ply: game.plies.length, shareOpen: false });
    },
    reset: () => {
      running?.abort();
      running = null;
      set(empty);
    },
    go: (where) => {
      const { game, ply } = get();
      if (game) set({ ply: navigate(ply, game.plies.length, where) });
    },
    setPly: (ply) => {
      const { game } = get();
      if (game) set({ ply: Math.max(0, Math.min(game.plies.length, ply)) });
    },
    setShareOpen: (shareOpen) => set({ shareOpen }),
  };
});
