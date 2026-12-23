'use client';

// Общие части экрана разбора и карточки итогов (CHE-45).
import { MOVE_BADGE, TITLES, type MoveRate, type TitleId } from '@chess/chess-core';
import type { AiLevel, Color, MoveClass } from '@chess/contract';
import { useMemo, useRef, type PointerEvent } from 'react';
import { squareToView } from '@/components/board/game/coords';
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
        <img src={`/assets/badges/${cls}.png?v=2`} alt="" draggable={false} />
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
  rate: MoveRate;
  label: string;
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
  className,
  asImage = false,
}: {
  curve: readonly number[];
  dots: readonly GraphDot[];
  cur?: number;
  onPick?: (ply: number) => void;
  className?: string;
  /**
   * Кривая картинкой (карточка): html-to-image теряет стили инлайнового SVG и рисует его чёрным,
   * а `<img>` со своими цветами переносит как есть.
   */
  asImage?: boolean;
}) {
  const n = Math.max(1, curve.length - 1);
  const pts = curve.map((w, i) => [(i / n) * 1000, 100 - w] as const);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
  const boxRef = useRef<HTMLDivElement>(null);
  const scrubbing = useRef(false);

  const pickAt = (e: PointerEvent<HTMLDivElement>) => {
    if (!onPick || !boxRef.current) return;
    const rect = boxRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onPick(Math.round(ratio * n));
  };

  return (
    <div
      ref={boxRef}
      className={`rv-graph${onPick ? ' interactive' : ''}${className ? ` ${className}` : ''}`}
      role="group"
      aria-label="График перелома партии"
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
      {asImage ? (
        <img className="gimg" src={graphImage(line)} alt="" />
      ) : (
        <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden>
          {line && <path className="gw" d={`${line}L1000,100L0,100Z`} />}
          <path className="gmid" d="M0,50H1000" />
          {line && <path className="gline" d={line} />}
        </svg>
      )}
      {cur !== undefined && <span className="gcur" style={{ left: `${(cur / n) * 100}%` }} aria-hidden />}
      {dots.map((d) => {
        const pt = pts[d.ply];
        if (!pt) return null;
        const style = { left: `${pt[0] / 10}%`, top: `${pt[1]}%` };
        return onPick ? (
          <button
            key={d.ply}
            type="button"
            className={`gdot${d.ply === cur ? ' cur' : ''}`}
            data-rate={d.rate}
            data-ply={d.ply}
            style={style}
            aria-label={d.label}
            title={d.label}
            onClick={() => onPick(d.ply)}
          />
        ) : (
          <span key={d.ply} className="gdot" data-rate={d.rate} style={style} aria-hidden />
        );
      })}
    </div>
  );
}

/** Цвет токена темы (`--eval-w` и т. п.) на момент отрисовки. */
function token(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

/** Кривая графика отдельной SVG-картинкой с цветами токенов (для PNG карточки). */
export function graphImage(line: string): string {
  const w = token('--eval-w', '#ffffff');
  const ink = token('--fg', '#1f2638');
  const mid = token('--fg-faint', '#677790');
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 100" preserveAspectRatio="none">` +
    (line ? `<path d="${line}L1000,100L0,100Z" fill="${w}"/>` : '') +
    `<path d="M0,50H1000" stroke="${mid}" stroke-width="2" stroke-dasharray="8 8" vector-effect="non-scaling-stroke" fill="none"/>` +
    (line ? `<path d="${line}" stroke="${ink}" stroke-width="4" stroke-linejoin="round" vector-effect="non-scaling-stroke" fill="none"/>` : '') +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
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
      return [{ ply: p.ply, rate: badge.rate, label: momentLabel(p, badge) }];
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

