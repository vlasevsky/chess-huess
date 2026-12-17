'use client';

import type { PieceColor, PieceKind } from '../game/boardState';
import { useSettings } from '@/features/settings/settingsStore';
import { useSceneStore } from '../game/sceneStore';

const FILES = 'abcdefgh';
// U+FE0E — текстовое начертание: без него ♟ на части систем рисуется эмодзи.
const GLYPHS: Record<PieceKind, string> = { k: '♚\uFE0E', q: '♛\uFE0E', r: '♜\uFE0E', b: '♝\uFE0E', n: '♞\uFE0E', p: '♟\uFE0E' };
const NAMES: Record<PieceKind, string> = { k: 'король', q: 'ферзь', r: 'ладья', b: 'слон', n: 'конь', p: 'пешка' };
const COLOR_NAMES: Record<PieceColor, string> = { w: 'белый', b: 'чёрный' };

/** Клетки в порядке отрисовки: сверху вниз, слева направо, с точки зрения orientation. */
export function boardSquares(orientation: PieceColor): string[] {
  const ranks = orientation === 'w' ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
  const files = orientation === 'w' ? FILES.split('') : FILES.split('').reverse();
  return ranks.flatMap((r) => files.map((f) => `${f}${r}`));
}

const isLight = (square: string) => (FILES.indexOf(square[0]!) + Number(square[1])) % 2 === 1;

/**
 * Простая 2D-доска на случай, когда WebGL недоступен. Читает тот же sceneStore,
 * что и 3D-сцена: позиция, подсветка, ввод клик-клик через onSquare.
 */
export function Board2D() {
  const pieces = useSceneStore((s) => s.pieces);
  const orientation = useSceneStore((s) => s.orientation);
  const lastMove = useSceneStore((s) => s.lastMove);
  const checked = useSceneStore((s) => s.checked);
  const input = useSceneStore((s) => s.input);
  const onSquare = useSceneStore((s) => s.onSquare);
  const showMoves = useSettings((s) => s.showMoves);

  const bySquare = new Map(pieces.map((p) => [p.square, p]));
  const squares = boardSquares(orientation);
  const bottomRank = orientation === 'w' ? '1' : '8';
  const leftFile = orientation === 'w' ? 'a' : 'h';

  return (
    <div className="board2d" role="group" aria-label="Шахматная доска">
      {squares.map((sq) => {
        const piece = bySquare.get(sq);
        const label = piece ? `${sq}, ${COLOR_NAMES[piece.color]} ${NAMES[piece.kind]}` : sq;
        const cls = [
          'board2d-square',
          isLight(sq) ? 'light' : 'dark',
          lastMove?.includes(sq) ? 'last' : '',
          input.selected === sq ? 'selected' : '',
          showMoves && input.targets.includes(sq) ? (piece ? 'target capture' : 'target') : '',
          piece?.kind === 'k' && piece.color === checked ? 'check' : '',
        ]
          .filter(Boolean)
          .join(' ');
        return (
          <button
            key={sq}
            type="button"
            className={cls}
            aria-label={label}
            aria-pressed={input.selected === sq}
            data-square={sq}
            disabled={!onSquare}
            onClick={() => onSquare?.(sq)}
          >
            {piece && <span className={`board2d-piece ${piece.color}`}>{GLYPHS[piece.kind]}</span>}
            {sq[1] === bottomRank && <span className="board2d-file" aria-hidden>{sq[0]}</span>}
            {sq[0] === leftFile && <span className="board2d-rank" aria-hidden>{sq[1]}</span>}
          </button>
        );
      })}
    </div>
  );
}
