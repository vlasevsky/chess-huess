'use client';

import type { EndReason, FEN, GameResult, UCI } from '@chess/contract';
import { useEffect, useMemo, useRef } from 'react';
import { useBoardStore } from '@/components/board/game/boardStore';
import type { PhoneScreen } from '@/components/layout/AppShell';
import { buildReviewGame, canReview, navKey, type ReviewGame } from './model';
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
 * Пока открыт разбор, доска показывает позицию выбранного хода (без анимации — листание
 * мгновенное). Если экран партии перезагрузил позицию (сверка с сервером), вернём выбранную.
 */
export function useReviewScene() {
  const open = useReviewStore((s) => s.open);
  const ply = useReviewStore((s) => s.ply);
  const game = useReviewStore((s) => s.game);
  const previewLine = useReviewStore((s) => s.previewLine);
  const sceneGen = useBoardStore((s) => s.generation);
  const scenePly = useBoardStore((s) => s.ply);
  const loadedPreviewKey = useRef<string | null>(null);

  useEffect(() => {
    if (!open || !game) {
      loadedPreviewKey.current = null;
      return;
    }
    const scene = useBoardStore.getState();
    if (previewLine) {
      const targetPly = previewLine.basePly + previewLine.step;
      const key = `${game.key}:${previewLine.basePly}:${previewLine.step}:${previewLine.moves.map((m) => m.uci).join(',')}`;
      // Не перезагружаем ту же позицию превью повторно — иначе инкремент generation вызовет бесконечный цикл (React #185).
      if (loadedPreviewKey.current === key && scene.ply === targetPly) return;
      loadedPreviewKey.current = key;
      const base = game.plies.slice(0, previewLine.basePly).map((p) => [p.uci, p.san] as const);
      const extra = previewLine.moves.slice(0, previewLine.step).map((m) => [m.uci, m.san] as const);
      scene.loadMoves([...base, ...extra]);
      return;
    }
    if (loadedPreviewKey.current !== null) {
      loadedPreviewKey.current = null;
      scene.loadMoves(game.plies.slice(0, ply).map((p) => [p.uci, p.san] as const));
      return;
    }
    if (scene.ply === ply) return;
    scene.loadMoves(game.plies.slice(0, ply).map((p) => [p.uci, p.san] as const));
  }, [open, ply, game, previewLine, sceneGen, scenePly]);
}

/** Позиция для плашек (взятые фигуры, перевес): на разборе — выбранного хода. */
export function useReviewFen(fallback: FEN): FEN {
  return useReviewStore((s) => {
    if (!s.open || !s.game) return fallback;
    return s.ply === 0 ? s.game.initialFen : (s.game.plies[s.ply - 1]?.fenAfter ?? fallback);
  });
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
