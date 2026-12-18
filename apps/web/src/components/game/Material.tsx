import { materialOf, type CapturedPiece, type Material } from '@chess/chess-core';
import type { Color, FEN } from '@chess/contract';
import { useMemo, type CSSProperties } from 'react';
import { useBoardTheme } from '@/components/board/theme';

/** Больше стольких одинаковых — одна фигура и «×N», чтобы строка влезала в плашку (docs/design/match.md). */
const STACK_MAX = 3;

/**
 * Геометрия строки в долях размера фигуры (CSS берёт те же числа из переменных, см. `.play-material` в globals.css):
 * следующая фигура в стопке сдвинута на STEP, между группами GAP, символ подписи («×8», «+12») — CHAR.
 */
export const MATERIAL_STEP = 0.5;
export const MATERIAL_GAP = 0.3;
const CHAR = 0.4;
/** Отступ подписи «×N» от фигуры и «+N» от последней группы. */
const TEXT_GAP = 0.15;
const NAMES: Record<CapturedPiece, string> = { p: 'пешка', n: 'конь', b: 'слон', r: 'ладья', q: 'ферзь' };

/** Взятые фигуры и перевес по позиции; пересчёт только при смене FEN. */
export function useMaterial(fen: FEN, initialFen?: FEN): Material {
  return useMemo(() => materialOf(fen, initialFen), [fen, initialFen]);
}

/** Подпись для скринридера: «Взято: пешка ×2, конь. Перевес +3». */
export function materialLabel(captured: readonly CapturedPiece[], advantage: number): string {
  const groups = group(captured).map(([k, n]) => (n > 1 ? `${NAMES[k]} ×${n}` : NAMES[k]));
  const parts = [];
  if (groups.length) parts.push(`Взято: ${groups.join(', ')}`);
  if (advantage > 0) parts.push(`Перевес +${advantage}`);
  return parts.join('. ');
}

/**
 * Ширина строки взятых фигур в размерах фигуры. CSS делит на неё ширину плашки и уменьшает фигуры,
 * если строка иначе не влезает (CHE-74): так при любом числе взятых всё остаётся внутри карточки.
 */
export function materialUnits(captured: readonly CapturedPiece[], advantage: number): number {
  const groups = group(captured);
  let u = 0;
  for (const [, n] of groups) {
    u += n > STACK_MAX ? 1 + TEXT_GAP + CHAR * (1 + String(n).length) : 1 + (n - 1) * MATERIAL_STEP;
  }
  u += Math.max(0, groups.length - 1) * MATERIAL_GAP;
  if (advantage > 0) u += (groups.length ? MATERIAL_GAP : 0) + CHAR * (1 + String(advantage).length);
  return Math.round(u * 100) / 100;
}

function group(captured: readonly CapturedPiece[]): [CapturedPiece, number][] {
  const out: [CapturedPiece, number][] = [];
  for (const k of captured) {
    const last = out.at(-1);
    if (last && last[0] === k) last[1]++;
    else out.push([k, 1]);
  }
  return out;
}

/**
 * Взятые фигуры и перевес на плашке игрока (UX/UI §3.3). `color` — сторона плашки:
 * взятые ею фигуры — цвета соперника, сгруппированы по типу. Перевес — только у ведущей стороны.
 */
export function PlateMaterial({ color, material }: { color: Color; material: Material }) {
  const pieces = useBoardTheme((s) => s.theme.pieces);
  const captured = material.captured[color];
  const advantage = material.advantage[color];
  if (!captured.length && advantage <= 0) return null;
  const pieceColor: Color = color === 'w' ? 'b' : 'w';
  const style = {
    '--mat-u': materialUnits(captured, advantage),
    '--mat-step': MATERIAL_STEP,
    '--mat-gap': MATERIAL_GAP,
    '--mat-char': CHAR,
    '--mat-text-gap': TEXT_GAP,
  } as CSSProperties;
  return (
    <span className="play-material" role="img" aria-label={materialLabel(captured, advantage)} data-testid={`material-${color}`}>
      <span className="play-material-row" style={style}>
        {group(captured).map(([k, n]) => (
          <span key={k} className={`play-captured ${pieceColor}`} data-piece={k} data-count={n} aria-hidden>
            {Array.from({ length: n > STACK_MAX ? 1 : n }, (_, i) => (
              <img key={i} src={pieces.src(pieceColor, k)} alt="" draggable={false} />
            ))}
            {n > STACK_MAX && <span className="play-count">×{n}</span>}
          </span>
        ))}
        {advantage > 0 && (
          <span className="play-advantage" aria-hidden>
            +{advantage}
          </span>
        )}
      </span>
    </span>
  );
}
