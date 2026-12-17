import { materialOf, type CapturedPiece, type Material } from '@chess/chess-core';
import type { Color, FEN } from '@chess/contract';
import { useMemo } from 'react';

// U+FE0E — текстовое начертание: без него ♟ на части систем рисуется эмодзи.
const GLYPHS: Record<CapturedPiece, string> = { p: '♟\uFE0E', n: '♞\uFE0E', b: '♝\uFE0E', r: '♜\uFE0E', q: '♛\uFE0E' };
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
  const captured = material.captured[color];
  const advantage = material.advantage[color];
  if (!captured.length && advantage <= 0) return null;
  const pieceColor: Color = color === 'w' ? 'b' : 'w';
  return (
    <span className="play-material" role="img" aria-label={materialLabel(captured, advantage)} data-testid={`material-${color}`}>
      {group(captured).map(([k, n]) => (
        <span key={k} className={`play-captured ${pieceColor}`} aria-hidden>
          {GLYPHS[k].repeat(n)}
        </span>
      ))}
      {advantage > 0 && (
        <span className="play-advantage" aria-hidden>
          +{advantage}
        </span>
      )}
    </span>
  );
}
