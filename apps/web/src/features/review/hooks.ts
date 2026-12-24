'use client';

import { createGame } from '@chess/chess-core';
import type { EndReason, FEN, GameResult, UCI } from '@chess/contract';
import { useEffect, useMemo, useRef } from 'react';
import { useBoardStore } from '@/components/board/game/boardStore';
import type { PhoneScreen } from '@/components/layout/AppShell';
import { clickSquare, EMPTY_INPUT } from '@/features/online/moveInput';
import { boardPly } from './cursor';
import { analysisAt, buildReviewGame, canReview, navKey, type ReviewGame } from './model';
import { useReviewRetry } from './retry';
import { useReviewStore } from './reviewStore';

/**
 * Экран партии отдаёт законченную партию: разбор стартует сразу в фоне (docs/design/review.md,
 * «Поток»). null — партия идёт или разбора нет; уход с экрана отменяет разбор.
 */
export function useReviewSource(game: ReviewGame | null) {
  const key = game?.key ?? null;
  useEffect(() => {
    const s = useReviewStore.getState();
    if (game) s.prepare(game);
    else if (s.game) s.reset();
    // Партию определяет ключ; новый объект с тем же ключом — та же партия.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => () => useReviewStore.getState().reset(), []);
}

/**
 * Законченная партия режима → разбор. `over` — партия окончена (не отменена); ходы в UCI.
 * Короткая партия (меньше 2 ходов у стороны) разбора не получает.
 */
export function useReviewGame(over: boolean, ucis: readonly UCI[], result: GameResult, endReason: EndReason | null, initialFen?: FEN) {
  const key = over ? [result, endReason ?? '', initialFen ?? '', ucis.join(' ')].join('|') : null;
  const game = useMemo(() => {
    if (key === null) return null;
    const g = buildReviewGame(key, ucis, result, endReason, initialFen);
    return canReview(g.plies) ? g : null;
    // Всё, от чего зависит партия, уже в ключе.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useReviewSource(game);
}

/**
 * Экран разбора на телефоне (CHE-245): сводка без доски и ходы. «Назад» из ходов ведёт в сводку,
 * из сводки — `onExit`: по умолчанию к итогу партии, доска снова показывает финальную позицию.
 */
export function useReviewScreen(onExit: () => void = exitReview): PhoneScreen {
  const tab = useReviewStore((s) => s.tab);
  if (tab === 'summary') return { view: 'summary', title: 'Разбор партии', onBack: onExit };
  return { view: 'moves', title: 'Разбор по ходам', onBack: () => useReviewStore.getState().setTab('summary') };
}

function exitReview() {
  const { game, closeReview } = useReviewStore.getState();
  if (game) useBoardStore.getState().loadMoves(game.plies.map((p) => [p.uci, p.san] as const));
  closeReview();
}

/** Открыт ли экран разбора. */
export function useReviewOpen(): boolean {
  return useReviewStore((s) => s.open);
}

/**
 * Пока открыт разбор, доска показывает позицию выбранного хода и шага, линию движка или ход
 * из «Найти лучший ход» (без анимации — листание мгновенное). Если экран партии перезагрузил
 * позицию (сверка с сервером), вернём выбранную.
 */
export function useReviewScene() {
  const open = useReviewStore((s) => s.open);
  const ply = useReviewStore((s) => boardPly(s.cursor));
  const game = useReviewStore((s) => s.game);
  const line = useReviewStore((s) => s.previewLine);
  const tried = useReviewRetry((s) => s.tried);
  const sceneGen = useBoardStore((s) => s.generation);
  /** Что мы поставили на доску и под каким номером: своя же загрузка не должна звать следующую (React #185). */
  const loaded = useRef<{ key: string; gen: number } | null>(null);

  useEffect(() => {
    if (!open || !game) {
      loaded.current = null;
      return;
    }
    const base = game.plies.slice(0, line ? line.basePly : ply);
    const extra = line ? line.moves.slice(0, line.step) : tried ? [tried] : [];
    const moves = [...base, ...extra].map((m) => [m.uci, m.san] as const);
    const key = `${game.key}:${moves.map(([uci]) => uci).join(' ')}`;
    const scene = useBoardStore.getState();
    if (loaded.current?.key === key && loaded.current.gen === scene.generation) return;
    // Разбор открыли на той позиции, что уже стоит на доске.
    const same = !loaded.current && scene.ply === moves.length && scene.lastSan === (moves.at(-1)?.[1] ?? null);
    if (!same) scene.loadMoves(moves);
    loaded.current = { key, gen: useBoardStore.getState().generation };
  }, [open, ply, game, line, tried, sceneGen]);
}

/** Позиция для плашек (взятые фигуры, перевес): на разборе — та, что на доске разбора. */
export function useReviewFen(fallback: FEN): FEN {
  return useReviewStore((s) => {
    if (!s.open || !s.game) return fallback;
    const ply = boardPly(s.cursor);
    return ply === 0 ? s.game.initialFen : (s.game.plies[ply - 1]?.fenAfter ?? fallback);
  });
}

/** «Найти лучший ход» (CHE-135): пока ответа нет, доска принимает ход игрока. */
export function useReviewRetryInput() {
  const ply = useReviewRetry((s) => (s.revealed || s.tried ? null : s.ply));
  useEffect(() => {
    const { game, analysis } = useReviewStore.getState();
    const p = ply === null ? undefined : game?.plies[ply - 1];
    const a = ply === null ? undefined : analysisAt(analysis, ply);
    if (!p || !a) return;
    const board = useBoardStore.getState();
    const rules = createGame(p.fenBefore);
    const task = { fenBefore: p.fenBefore, color: p.color, best: a.bestMove, evalBefore: a.evalBefore };
    const play = (uci: UCI) => void useReviewRetry.getState().attempt(task, uci);
    board.setOnSquare((sq) => {
      const res = clickSquare(rules, p.color, useBoardStore.getState().input, sq);
      board.setInput(res.input);
      if (res.kind === 'move') play(res.uci);
      else if (res.kind === 'promote')
        void board.askPromotion({ from: res.from, to: res.to, color: p.color }).then((piece) => {
          if (piece) play(`${res.from}${res.to}${piece}`);
        });
    });
    return () => {
      board.setOnSquare(null);
      board.setInput(EMPTY_INPUT);
    };
  }, [ply]);
}

/** ← → Home End листают ходы, пока открыт разбор и нет модалки или меню поверх. */
export function useReviewKeys() {
  const open = useReviewStore((s) => s.open);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const where = navKey(e);
      if (!where || e.defaultPrevented) return;
      if (useReviewStore.getState().shareOpen || document.querySelector('[aria-modal="true"]')) return;
      const t = e.target;
      if (t instanceof Element && t.closest('input, textarea, select, [contenteditable="true"]')) return;
      e.preventDefault();
      useReviewStore.getState().go(where);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
}
