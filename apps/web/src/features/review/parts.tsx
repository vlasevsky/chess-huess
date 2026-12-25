'use client';

// Общие части экрана разбора и карточки итогов (CHE-45).
import { MOVE_BADGE, TITLES, type MoveRate, type TitleId } from '@chess/chess-core';
import type { AiLevel, Color, Eval, MoveClass } from '@chess/contract';
import { useMemo, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { squareToView } from '@/components/board/game/coords';
import { classColor, classIcon } from '@/components/game/moveClass';
import { AiAvatar, Avatar } from '@/components/profile/Avatar';
import { momentLabel } from './model';
import { useReviewStore } from './reviewStore';

/** Игрок на разборе и карточке: имя, аватарка ('ai' / { aiLevel } — портрет ИИ) и статус присутствия в дуэли. */
export interface ReviewPlayer {
  name: string;
  avatar: number | 'ai' | { aiLevel: AiLevel } | null | undefined;
  /** Онлайн-разбор (CHE-117): «смотрит разбор» / «ждёт реванша» / «ушёл». */
  status?: string | null;
}

export const SIDE_NAME: Record<Color, string> = { w: 'белые', b: 'чёрные' };

/** Бейдж класса хода: при переданном `cls` показывает графический бейдж темы «Зал Мастера» (CHE-97/136). */
export function RateMark({ rate, mark, cls, className }: { rate: MoveRate; mark: string; cls?: MoveClass; className?: string }) {
  if (cls) {
    return (
      <span className={`rmark rmark-img${className ? ` ${className}` : ''}`} data-rate={rate} data-class={cls} aria-hidden>
        <img src={classIcon(cls)} alt="" draggable={false} />
        <span className="visually-hidden">{mark}</span>
      </span>
    );
  }
  return (
    <span className={`rmark${className ? ` ${className}` : ''}`} data-rate={rate} aria-hidden>
      {mark}
    </span>
  );
}

/** Аватарка на разборе и карточке: портрет игрока или портрет уровня ИИ. */
export function ReviewAvatar({ avatar, size }: { avatar: ReviewPlayer['avatar']; size: number }) {
  if (avatar === 'ai') {
    return <AiAvatar level={3} size={size} />;
  }
  if (avatar && typeof avatar === 'object' && 'aiLevel' in avatar) {
    return <AiAvatar level={avatar.aiLevel} size={size} />;
  }
  return <Avatar id={avatar} size={size} />;
}


/** Стрелка лучшего хода или ответа соперника (variant='danger'): viewBox 0..80, клетка = 10. */
export function BestArrow({
  from,
  to,
  orientation,
  variant = 'best',
}: {
  from: string;
  to: string;
  orientation: Color;
  variant?: 'best' | 'danger';
}) {
  const d = arrowPath(from, to, orientation);
  const isDanger = variant === 'danger';
  const color = isDanger ? 'var(--danger)' : 'var(--arrow-best)';
  const markerId = isDanger ? 'rv-ah-danger' : 'rv-ah';
  return (
    <svg
      className={`rv-arrow${isDanger ? ' rv-arrow-danger' : ''}`}
      viewBox="0 0 80 80"
      aria-hidden
      data-testid={isDanger ? 'reply-arrow' : 'best-arrow'}
      data-from={from}
      data-to={to}
    >
      <defs>
        <marker id={markerId} viewBox="0 0 10 10" refX="1.5" refY="5" markerWidth="2.6" markerHeight="2.6" orient="auto">
          <path d="M0,0L10,5L0,10Z" fill={color} />
        </marker>
      </defs>
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        markerEnd={`url(#${markerId})`}
      />
    </svg>
  );
}

export function arrowPath(from: string, to: string, orientation: Color): string {
  const c = (sq: string): [number, number] => {
    const v = squareToView(sq, orientation);
    return [v.col * 10 + 5, v.row * 10 + 5];
  };
  const [x1, y1] = c(from);
  const [x2, y2] = c(to);
  const dx = Math.abs(x2 - x1);
  const dy = Math.abs(y2 - y1);
  const knight = (dx === 10 && dy === 20) || (dx === 20 && dy === 10);
  const pts: [number, number][] = knight
    ? dy > dx
      ? [[x1, y1], [x1, y2], [x2, y2]]
      : [[x1, y1], [x2, y1], [x2, y2]]
    : [[x1, y1], [x2, y2]];
  // Конец короче на длину наконечника: остриё — у центра клетки.
  const [px, py] = pts[pts.length - 2]!;
  const len = Math.hypot(x2 - px, y2 - py);
  const k = (len - 3.2) / len;
  pts[pts.length - 1] = [px + (x2 - px) * k, py + (y2 - py) * k];
  return pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`).join('');
}

/** Точка графика: ключевой момент партии. */
export interface GraphDot {
  ply: number;
  cls: MoveClass;
  label: string;
}

/** Форматирует оценку для подписи графика разбора (CHE-289): отличает мат от чисел и пропуск от нуля. */
export function formatGraphEval(ev: Eval | null | undefined): {
  side: 'w' | 'b' | 'even' | 'none';
  text: string;
  short: string;
} {
  if (!ev) return { side: 'none', text: 'Нет оценки', short: '—' };
  if (ev.type === 'mate') {
    if (ev.value > 0) return { side: 'w', text: `Мат белых в ${ev.value}`, short: `М${ev.value}` };
    if (ev.value < 0) return { side: 'b', text: `Мат чёрных в ${Math.abs(ev.value)}`, short: `М${Math.abs(ev.value)}` };
    return { side: 'even', text: 'Мат', short: '#' };
  }
  if (Math.abs(ev.value) < 15) return { side: 'even', text: 'Равенство 0.0', short: '0.0' };
  const pawns = (Math.abs(ev.value) / 100).toFixed(1);
  if (ev.value > 0) return { side: 'w', text: `Белые +${pawns}`, short: `+${pawns}` };
  return { side: 'b', text: `Чёрные −${pawns}`, short: `−${pawns}` };
}

/**
 * График перелома: шанс белых по ходам (светлая заливка снизу — перевес белых), пунктир —
 * равенство, точки — ключевые моменты. На разборе точки — кнопки, текущий ход — золотая вертикаль.
 */
export function EvalGraph({
  curve,
  dots,
  cur,
  onPick,
  currentMoveLabel,
  currentEval,
  className,
}: {
  curve: readonly number[];
  dots: readonly GraphDot[];
  cur?: number;
  onPick?: (ply: number) => void;
  /** Подпись выбранного полухода (например, «3… ♘f6» или «Начальная позиция»). */
  currentMoveLabel?: string;
  /** Оценка на выбранном полуходе (`null` — пропуск оценки, не путать с 0.0). */
  currentEval?: Eval | null;
  className?: string;
}) {
  const n = Math.max(1, curve.length - 1);
  const pts = curve.map((w, i) => [(i / n) * 1000, 100 - w] as const);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
  const boxRef = useRef<HTMLDivElement>(null);
  const scrubbing = useRef(false);
  const evalInfo = currentEval !== undefined ? formatGraphEval(currentEval) : null;

  const pickAt = (e: PointerEvent<HTMLDivElement>) => {
    if (!onPick || !boxRef.current) return;
    const rect = boxRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onPick(Math.round(ratio * n));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!onPick) return;
    const now = cur ?? 0;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      e.stopPropagation();
      onPick(Math.max(0, now - 1));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      onPick(Math.min(n, now + 1));
    } else if (e.key === 'Home') {
      e.preventDefault();
      e.stopPropagation();
      onPick(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      e.stopPropagation();
      onPick(n);
    }
  };

  const valueText = [currentMoveLabel, evalInfo?.text].filter(Boolean).join(' · ') || undefined;

  return (
    <div className={`rv-graph-wrap${className ? ` ${className}` : ''}`}>
      {onPick && (currentMoveLabel || evalInfo) && (
        <div className="rv-graph-head" data-testid="rv-graph-readout">
          <span className="rv-graph-move">{currentMoveLabel ?? `Полуход ${cur ?? 0}`}</span>
          {evalInfo && (
            <span className={`rv-graph-eval side-${evalInfo.side}`} data-eval-side={evalInfo.side}>
              {evalInfo.text}
            </span>
          )}
        </div>
      )}
      <div
        ref={boxRef}
        className={`rv-graph${onPick ? ' interactive' : ''}`}
        role={onPick ? 'slider' : 'group'}
        tabIndex={onPick ? 0 : undefined}
        aria-label="График перелома партии"
        aria-valuemin={onPick ? 0 : undefined}
        aria-valuemax={onPick ? n : undefined}
        aria-valuenow={onPick ? (cur ?? 0) : undefined}
        aria-valuetext={onPick ? valueText : undefined}
        onKeyDown={onKeyDown}
        onPointerDown={(e) => {
          if (!onPick || (e.target instanceof Element && e.target.closest('button'))) return;
          scrubbing.current = true;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          pickAt(e);
        }}
        onPointerMove={(e) => {
          if (scrubbing.current) pickAt(e);
        }}
        onPointerUp={() => {
          scrubbing.current = false;
        }}
        onPointerCancel={() => {
          scrubbing.current = false;
        }}
      >
        <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden>
          {line && <path className="gw" d={`${line}L1000,100L0,100Z`} />}
          <path className="gmid" d="M0,50H1000" />
          {line && <path className="gline" d={line} />}
        </svg>
        {onPick && (
          <>
            <span className="gaxis gaxis-b" aria-hidden>Чёрные</span>
            <span className="gaxis gaxis-zero" aria-hidden>0.0</span>
            <span className="gaxis gaxis-w" aria-hidden>Белые</span>
          </>
        )}
        {cur !== undefined && <span className="gcur" style={{ left: `${(cur / n) * 100}%` }} aria-hidden />}
        {dots.map((d) => {
          const pt = pts[d.ply];
          if (!pt) return null;
          const style = { ...classColor(d.cls), left: `${pt[0] / 10}%`, top: `${pt[1]}%` };
          return onPick ? (
            <button
              key={d.ply}
              type="button"
              className={`gdot${d.ply === cur ? ' cur' : ''}`}
              data-class={d.cls}
              data-ply={d.ply}
              style={style}
              aria-label={d.label}
              title={d.label}
              onClick={() => onPick(d.ply)}
            />
          ) : (
            <span key={d.ply} className="gdot" data-class={d.cls} style={style} aria-hidden />
          );
        })}
      </div>
    </div>
  );
}

const DOT_CLASSES: ReadonlySet<MoveClass> = new Set(['brilliant', 'great', 'miss', 'mistake', 'blunder']);

/** Точки графика только для ключевых классов (CHE-100: brilliant, great, miss, mistake, blunder). */
export function useGraphDots(): GraphDot[] {
  const moments = useReviewStore((s) => s.moments);
  const game = useReviewStore((s) => s.game);
  return useMemo(() => {
    if (!game) return [];
    return moments.flatMap((m, i) => {
      if (!DOT_CLASSES.has(m.classification)) return [];
      const p = game.plies[m.ply - 1] ?? game.plies[i];
      if (!p) return [];
      const badge = MOVE_BADGE[m.classification];
      return [{ ply: p.ply, cls: m.classification, label: momentLabel(p, badge) }];
    });
  }, [moments, game]);
}


export function titleOf(id: TitleId): string {
  return TITLES[id];
}

/** Точность целым числом: 91.4 → «91». */
export function formatAccuracy(a: number): string {
  return String(Math.round(a));
}

