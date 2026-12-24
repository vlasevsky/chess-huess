'use client';

import type { Eval } from '@chess/contract';
import type { CSSProperties } from 'react';
import { useBoardStore } from '@/components/board/game/boardStore';
import { boardPly } from './cursor';
import { analysisAt } from './model';
import { useReviewStore } from './reviewStore';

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

  if (!open || curve.length === 0) return null;

  const whitePct = Math.max(0, Math.min(100, curve[ply] ?? 50));
  const moveAnalysis = ply > 0 ? analysisAt(analysis, ply) : analysisAt(analysis, 1);
  const ev: Eval | null = moveAnalysis ? (ply > 0 ? moveAnalysis.evalAfter : moveAnalysis.evalBefore) : null;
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
      aria-valuetext={label || `${Math.round(whitePct)}%`}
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
