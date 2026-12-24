'use client';

import { whiteWinPercent } from '@chess/chess-core';
import type { Eval } from '@chess/contract';
import type { CSSProperties } from 'react';
import { useBoardStore } from '@/components/board/game/boardStore';
import { boardPly } from './cursor';
import { analysisAt } from './model';
import { useReviewStore } from './reviewStore';
import { useVariation, variationEval } from './variation';

/** Форматирует оценку со стороны белых: `+1.4`, `−0.6`, `0.0`, `M3`, `−M2`. */
export function formatEvalLabel(ev: Eval): string {
  if (ev.type === 'mate') {
    if (ev.value === 0) return 'М';
    return ev.value > 0 ? `M${ev.value}` : `−M${Math.abs(ev.value)}`;
  }
  const pawns = ev.value / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return pawns > 0 ? `+${pawns.toFixed(1)}` : `−${Math.abs(pawns).toFixed(1)}`;
}

/**
 * Вертикальная шкала оценки слева от доски (CHE-99): только в Game Review.
 * 22 px, кость (белые) / чёрное дерево (чёрные), золотая риска 50%, подпись на стороне ведущего.
 * При развороте доски за чёрных шкала переворачивается. На телефоне — тонкая полоса над доской (phone.css), число — в карточке хода.
 */
export function EvalBar() {
  const open = useReviewStore((s) => s.open);
  const ply = useReviewStore((s) => boardPly(s.cursor));
  const curve = useReviewStore((s) => s.curve);
  const analysis = useReviewStore((s) => s.analysis);
  const orientation = useBoardStore((s) => s.orientation);

  const variation = useVariation();

  if (!open || (curve.length === 0 && !variation.base)) return null;

  let whitePct = curve[ply] ?? 50;
  let ev: Eval | null = (ply > 0 ? analysisAt(analysis, ply)?.evalAfter : analysisAt(analysis, 1)?.evalBefore) ?? null;
  if (variation.base) {
    ev = variationEval(variation, variation.step);
    // Пока движок считает, полоса стоит на последней известной оценке, числа нет.
    for (let i = variation.step; i >= 0; i--) {
      const known = variationEval(variation, i);
      if (!known) continue;
      const fen = variation.moves[i - 1]?.fenAfter ?? variation.base.fen;
      whitePct = whiteWinPercent(known, fen.split(' ')[1] === 'b' ? 'b' : 'w');
      break;
    }
  }
  const label = ev ? formatEvalLabel(ev) : '';
  const whiteLeads = whitePct >= 50;
  // За белых: белые снизу, чёрные сверху; за чёрных — наоборот.
  const flipped: boolean = orientation === 'b';
  const labelAtBottom = flipped ? !whiteLeads : whiteLeads;

  return (
    <div
      className={`rv-evalbar${flipped ? ' flipped' : ''}`}
      role="meter"
      aria-label="Оценка позиции"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(whitePct)}
      aria-valuetext={label || (variation.base && !variation.failed ? 'Считаем…' : `${Math.round(whitePct)}%`)}
      data-testid="eval-bar"
    >
      <div className="rv-evalbar-w" style={{ '--white': `${whitePct}%` } as CSSProperties} />
      <span className="rv-evalbar-mid" aria-hidden />
      {label && (
        <span className={`rv-evalbar-lbl ${labelAtBottom ? 'bot' : 'top'} ${whiteLeads ? 'on-w' : 'on-b'}`}>
          {label}
        </span>
      )}
    </div>
  );
}
