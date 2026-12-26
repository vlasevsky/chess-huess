'use client';

import { memo, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { classColor, classIcon } from '@/components/game/moveClass';
import { PromotionBackdrop, PromotionPicker } from '@/components/game/PromotionPicker';
import { arrowPath } from '@/features/review/parts';
import { useSettings } from '@/features/settings/settingsStore';
import type { BoardPiece, PieceColor, PieceKind } from './game/boardState';
import { useBoardStore } from './game/boardStore';
import { boardSquares, isLightSquare, squareToView, viewToSquare } from './game/coords';
import { cancelDrag, movePointer, pressSquare, releasePointer, useDragStore } from './game/dragStore';
import { arrivalMs, CAPTURE_FADE_MS, captureDelayMs, isReducedMotion } from './game/motion';
import { MoveFx, useMoveFx } from './MoveFx';
import { MonsterPiece, type PieceAnimState } from './MonsterPiece';
import { BoardPeekingMonsters } from './PeekingMonsters';
import { useSkinnedTheme, type BoardLayer, type PieceSet } from './theme';

export { boardSquares };

const NAMES: Record<PieceKind, string> = { k: 'король', q: 'ферзь', r: 'ладья', b: 'слон', n: 'конь', p: 'пешка' };
const FEMININE: ReadonlySet<PieceKind> = new Set(['r', 'p']);
const FILES = 'abcdefgh';

/** Согласованное по роду название фигуры для aria-label клетки (CHE-79). */
export function pieceAriaName(color: PieceColor, kind: PieceKind): string {
  const adj = FEMININE.has(kind) ? (color === 'w' ? 'белая' : 'чёрная') : color === 'w' ? 'белый' : 'чёрный';
  return `${adj} ${NAMES[kind]}`;
}

/** Брошенная мышью фигура висит, пока ход не сыгран; если ход так и не пришёл — возвращается. */
const HELD_TIMEOUT_MS = 1500;

/** Сколько видна подсказка о недопустимом ходе (CHE-282): прочитать две строки, потом вернуть прежний текст. */
export const HINT_MS = 4000;

function setCursor(cursor: string) {
  if (typeof document !== 'undefined') document.body.style.cursor = cursor;
}

/**
 * 2D-доска темы (слои «доска» и «фигуры»). Одна на все режимы: читает позицию, подсветку и ввод
 * из boardStore. Клетки — кнопки (клик-клик, клавиатура, e2e по `data-square`), фигуры — отдельный
 * слой поверх: каждая фигура едет к своей клетке CSS-переходом transform (композитор, 60 FPS,
 * прерываемо, в покое ничего не анимируется). Перетаскивание — указатель на всём окне.
 */
export function ChessBoard() {
  const theme = useSkinnedTheme();
  const orientation = useBoardStore((s) => s.orientation);
  const ply = useBoardStore((s) => s.ply);
  const interactive = useBoardStore((s) => s.onSquare !== null);
  const hint = useBoardStore((s) => s.hint);
  useEffect(() => {
    if (!hint) return;
    const id = window.setTimeout(() => useBoardStore.getState().setHint(null), HINT_MS);
    return () => window.clearTimeout(id);
  }, [hint]);
  const gridRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const rmbStartRef = useRef<string | null>(null);
  const [drawings, setDrawings] = useState<{ ply: number; arrows: [string, string][]; circles: string[] }>({
    ply: 0,
    arrows: [],
    circles: [],
  });
  const activeArrows = drawings.ply === ply ? drawings.arrows : [];
  const activeCircles = drawings.ply === ply ? drawings.circles : [];
  // Сквош фигуры и дрожь клетки — WAAPI по готовым элементам (CHE-39).
  useMoveFx(rootRef);

  // Указатель ведём на всём окне: фигура не теряется, если курсор ушёл с доски.
  useEffect(() => {
    const locate = (e: PointerEvent) => {
      const grid = gridRef.current;
      if (!grid) return { point: null, square: null };
      const r = grid.getBoundingClientRect();
      const point = { x: ((e.clientX - r.left) / r.width) * 8, y: ((e.clientY - r.top) / r.height) * 8 };
      return { point, square: viewToSquare(point.x, point.y, useBoardStore.getState().orientation) };
    };
    const move = (e: PointerEvent) => {
      const { point, square } = locate(e);
      movePointer({ pointerId: e.pointerId, x: e.clientX, y: e.clientY }, point, square);
    };
    const up = (e: PointerEvent) => {
      if (e.button === 2 && rmbStartRef.current) {
        const from = rmbStartRef.current;
        rmbStartRef.current = null;
        const to = locate(e).square;
        if (to) {
          const curPly = useBoardStore.getState().ply;
          if (to === from) {
            // Клик ПКМ по клетке: если был предход — снимаем его; иначе подсвечиваем клетку.
            if (useBoardStore.getState().cancelPremove()) {
              cancelDrag();
            } else {
              setDrawings((d) => {
                const circles = d.ply === curPly ? d.circles : [];
                const arrows = d.ply === curPly ? d.arrows : [];
                const exists = circles.includes(to);
                return { ply: curPly, arrows, circles: exists ? circles.filter((c) => c !== to) : [...circles, to] };
              });
            }
          } else {
            // Протяжка ПКМ от клетки к клетке: рисуем или убираем стрелку как на Chess.com.
            setDrawings((d) => {
              const circles = d.ply === curPly ? d.circles : [];
              const arrows = d.ply === curPly ? d.arrows : [];
              const exists = arrows.some(([a, b]) => a === from && b === to);
              return {
                ply: curPly,
                circles,
                arrows: exists ? arrows.filter(([a, b]) => !(a === from && b === to)) : [...arrows, [from, to]],
              };
            });
          }
        }
        return;
      }
      releasePointer({ pointerId: e.pointerId }, locate(e).square);
      setCursor('');
    };
    const cancel = () => {
      rmbStartRef.current = null;
      cancelDrag();
      setCursor('');
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    // Esc снимает предход (CHE-62) или выбор фигуры (CHE-282), окно поверх доски закрывается первым; меню превращения закрывается своим Esc.
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || useBoardStore.getState().promotion) return;
      const board = useBoardStore.getState();
      if (!board.cancelPremove()) {
        if (e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
        if (!board.onSquare || (!board.input.selected && !board.hint)) return;
        board.clearInput();
      }
      cancelDrag();
      setCursor('');
    };
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key);
      cancel();
    };
  }, []);

  // ПКМ по доске: снимает предход или рисует стрелки — браузерное контекстное меню подавляем.
  const onContextMenu = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (useBoardStore.getState().cancelPremove()) {
      cancelDrag();
    }
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const square = (e.target as HTMLElement).closest<HTMLElement>('[data-square]')?.dataset.square;
    if (e.button === 2) {
      if (square) {
        e.preventDefault();
        rmbStartRef.current = square;
      }
      return;
    }
    if (e.button !== 0) return;
    // ЛКМ по доске очищает нарисованные стрелки и кружки.
    if (activeArrows.length > 0 || activeCircles.length > 0) {
      setDrawings({ ply, arrows: [], circles: [] });
    }
    if (!square) return;
    // Без выделения текста и «призрака» картинки при перетаскивании.
    e.preventDefault();
    if (pressSquare(square, { pointerId: e.pointerId, x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch' })) setCursor('grabbing');
  };

  const style = { '--coord': theme.board.coords } as CSSProperties;

  return (
    <div
      ref={rootRef}
      className={`cb${interactive ? ' interactive' : ''}${theme.board.art ? ' cb-skinned' : ''}`}
      data-board={theme.board.id}
      style={style}
      data-orientation={orientation}
      onContextMenu={onContextMenu}
    >
      <BoardPeekingMonsters />
      {theme.board.art && <img className="cb-art" src={theme.board.art} alt="" draggable={false} />}
      <Squares layer={theme.board} gridRef={gridRef} onPointerDown={onPointerDown} circles={activeCircles} />
      {theme.board.frame && <img className="cb-frame" src={theme.board.frame} alt="" draggable={false} />}
      {theme.board.frame && <Coords orientation={orientation} />}
      <MoveFx layer="under" />
      <Pieces set={theme.pieces} />
      <MoveFx layer="over" />
      {activeArrows.length > 0 && <UserArrows arrows={activeArrows} orientation={orientation} />}
      <Marks />
      <Promotion set={theme.pieces} />
      <BoardLiveRegion />
    </div>
  );
}

/** Озвучивает для экранного диктора выбранную фигуру, сыгранный ход, очередь и результат (CHE-285). */
function BoardLiveRegion() {
  const ply = useBoardStore((s) => s.ply);
  const lastSan = useBoardStore((s) => s.lastSan);
  const checked = useBoardStore((s) => s.checked);
  const mated = useBoardStore((s) => s.mated);
  const selected = useBoardStore((s) => s.input.selected);
  const targets = useBoardStore((s) => s.input.targets);
  const pieces = useBoardStore((s) => s.pieces);

  const announcement = useMemo(() => {
    if (selected) {
      const piece = pieces.find((p) => p.square === selected);
      const who = piece ? `${selected}, ${pieceAriaName(piece.color, piece.kind)}` : selected;
      return `Выбрано: ${who}. Доступных ходов: ${targets.length}.`;
    }
    if (ply > 0 && lastSan) {
      const status = mated ? ', мат. Партия окончена.' : checked ? ', шах.' : '.';
      const nextTurn = mated ? '' : ply % 2 === 1 ? ' Ход чёрных.' : ' Ход белых.';
      return `Ход ${lastSan}${status}${nextTurn}`;
    }
    return '';
  }, [ply, lastSan, checked, mated, selected, targets.length, pieces]);

  return (
    <div className="visually-hidden" aria-live="polite" aria-atomic="true" data-testid="board-live-region">
      {announcement}
    </div>
  );
}

/** Слой пользовательских стрелок, нарисованных ПКМ на доске (как на Chess.com). */
function UserArrows({ arrows, orientation }: { arrows: readonly [string, string][]; orientation: PieceColor }) {
  return (
    <svg className="cb-user-arrows" viewBox="0 0 80 80" aria-hidden data-testid="user-arrows">
      <defs>
        <marker id="cb-uah" viewBox="0 0 10 10" refX="1.5" refY="5" markerWidth="2.6" markerHeight="2.6" orient="auto">
          <path d="M0,0L10,5L0,10Z" fill="rgba(235, 168, 52, 0.88)" />
        </marker>
      </defs>
      {arrows.map(([from, to]) => (
        <path
          key={`${from}-${to}`}
          d={arrowPath(from, to, orientation)}
          fill="none"
          stroke="rgba(235, 168, 52, 0.88)"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
          markerEnd="url(#cb-uah)"
        />
      ))}
    </svg>
  );
}

function Squares({
  layer,
  gridRef,
  onPointerDown,
  circles,
}: {
  layer: BoardLayer;
  gridRef: React.RefObject<HTMLDivElement | null>;
  onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => void;
  circles: readonly string[];
}) {
  const pieces = useBoardStore((s) => s.pieces);
  const orientation = useBoardStore((s) => s.orientation);
  const lastMove = useBoardStore((s) => s.lastMove);
  const checked = useBoardStore((s) => s.checked);
  const mated = useBoardStore((s) => s.mated);
  const input = useBoardStore((s) => s.input);
  const onSquare = useBoardStore((s) => s.onSquare);
  const premove = useBoardStore((s) => s.premove);
  const hover = useDragStore((s) => s.hover);
  const dragging = useDragStore((s) => s.dragging);
  const touch = useDragStore((s) => s.touch);
  // «Показывать доступные ходы» выкл. — цели не рисуем, но ход в них по-прежнему проходит.
  const showMoves = useSettings((s) => s.showMoves);
  const showCoords = useSettings((s) => s.showCoords ?? true);

  // Roving tabindex (CHE-285): одна остановка Tab на доске, стрелки двигают фокус по видимой ориентации.
  const [focusSq, setFocusSq] = useState<string>('e2');
  const squares = useMemo(() => boardSquares(orientation), [orientation]);
  const activeSq = squares.includes(focusSq) ? focusSq : orientation === 'w' ? 'e2' : 'e7';

  const onSquareKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>, sq: string, index: number) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Escape') {
      if (useBoardStore.getState().promotion) return;
      const st = useBoardStore.getState();
      if (st.input.selected || st.premove) {
        e.preventDefault();
        e.stopPropagation();
        st.setInput({ selected: null, targets: [] });
        st.cancelPremove();
        cancelDrag();
      }
      return;
    }
    const col = index % 8;
    const row = Math.floor(index / 8);
    let nextCol = col;
    let nextRow = row;
    if (e.key === 'ArrowRight') nextCol = Math.min(7, col + 1);
    else if (e.key === 'ArrowLeft') nextCol = Math.max(0, col - 1);
    else if (e.key === 'ArrowDown') nextRow = Math.min(7, row + 1);
    else if (e.key === 'ArrowUp') nextRow = Math.max(0, row - 1);
    else if (e.key === 'Home') nextCol = 0;
    else if (e.key === 'End') nextCol = 7;
    else return;

    e.preventDefault();
    e.stopPropagation();
    const nextSq = squares[nextRow * 8 + nextCol];
    if (!nextSq || nextSq === sq) return;
    setFocusSq(nextSq);
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-square="${nextSq}"]`)?.focus();
  };

  const bySquare = new Map(pieces.map((p) => [p.square, p]));
  const light = layer.light ? { backgroundImage: `url('${layer.light}')` } : {};
  const dark = layer.dark ? { backgroundImage: `url('${layer.dark}')` } : {};

  return (
    <div className="cb-grid" role="group" aria-label="Шахматная доска" ref={gridRef} onPointerDown={onPointerDown}>
      {squares.map((sq, i) => {
        const piece = bySquare.get(sq);
        const alert = piece?.kind === 'k' && piece.color === checked ? (mated ? 'mate' : 'check') : null;
        const label = piece ? `${sq}, ${pieceAriaName(piece.color, piece.kind)}${alert ? (alert === 'mate' ? ', мат' : ', шах') : ''}` : sq;
        const isTarget = showMoves && input.targets.includes(sq);
        const cls = [
          'cb-sq',
          isLightSquare(sq) ? 'light' : 'dark',
          piece ? 'has-piece' : '',
          lastMove?.includes(sq) ? 'last' : '',
          circles.includes(sq) ? 'rmb-mark' : '',
          premove?.includes(sq) ? 'premove' : '',
          input.selected === sq ? 'selected' : '',
          input.premove && (input.selected === sq || isTarget) ? 'pre' : '',
          isTarget ? (piece ? 'target capture' : 'target') : '',
          dragging && hover === sq && hover !== dragging && input.targets.includes(sq) ? 'hover' : '',
          touch && dragging && hover === sq ? 'finger' : '',
          alert === 'mate' ? 'check mate' : (alert ?? ''),
        ]
          .filter(Boolean)
          .join(' ');
        // Каждая клетка показывает свой кусок текстуры 4×4, чтобы клетки не выглядели одинаковыми.
        const col = i % 8;
        const row = Math.floor(i / 8);
        return (
          <button
            key={sq}
            type="button"
            className={cls}
            style={{ ...(isLightSquare(sq) ? light : dark), backgroundPosition: `${(col % 4) * 33.333}% ${(row % 4) * 33.333}%` }}
            aria-label={label}
            aria-pressed={input.selected === sq}
            data-square={sq}
            data-premove={premove?.[0] === sq ? 'from' : premove?.[1] === sq ? 'to' : undefined}
            tabIndex={onSquare ? (sq === activeSq ? 0 : -1) : -1}
            disabled={!onSquare}
            onFocus={() => setFocusSq(sq)}
            onKeyDown={(e) => onSquareKeyDown(e, sq, i)}
            // Мышь и палец идут через pointerdown (клик-клик и drag); здесь — только клавиатура.
            onClick={(e) => {
              if (e.detail === 0) onSquare?.(sq);
            }}
          >
            {alert && <KingAlert mate={alert === 'mate'} right={col === 0} />}
            {!layer.frame && showCoords && col === 0 && (
              <span className="cb-c-rank" aria-hidden>
                {sq[1]}
              </span>
            )}
            {!layer.frame && showCoords && row === 7 && (
              <span className="cb-c-file" aria-hidden>
                {sq[0]}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Отметка шаха и мата на клетке короля (CHE-284): контур по краю и значок в свободном углу, под слоем фигур.
 * Шах — «!» в круге, мат — крестик в квадрате: различимы без цвета и без движения.
 */
function KingAlert({ mate, right }: { mate: boolean; right: boolean }) {
  return (
    <span className={`cb-alert${right ? ' right' : ''}`} aria-hidden>
      <svg viewBox="0 0 24 24">
        {mate ? <rect x="1.5" y="1.5" width="21" height="21" rx="4" /> : <circle cx="12" cy="12" r="10.5" />}
        <path d={mate ? 'M7.5 7.5l9 9m0-9l-9 9' : 'M12 6v7m0 4.4v.1'} />
      </svg>
    </span>
  );
}

/**
 * Бейджи оценки над клетками (CHE-44): значок и слово, цвет — токен класса хода.
 * Появление 360 мс ease-out и вспышка цвета оценки (у `!!` ярче); при reduced-motion — сразу.
 * Ввод не перекрывают (`pointer-events: none`).
 */
function Marks() {
  const marks = useBoardStore((s) => s.marks);
  const orientation = useBoardStore((s) => s.orientation);
  if (marks.length === 0) return null;
  return (
    <div className="cb-marks">
      {marks.map((m) => {
        const { col, row } = squareToView(m.square, orientation);
        return (
          <div
            key={m.key}
            className="cb-mark-cell"
            data-mark-square={m.square}
            style={{ ...(m.cls ? classColor(m.cls) : { '--rate': `var(--rate-${m.rate})` }), transform: `translate(${col * 100}%, ${row * 100}%)` } as CSSProperties}
          >
            <span className={`cb-mark-flash${m.rate === 'brilliant' ? ' bright' : ''}`} aria-hidden />
            <div
              className={`rate-badge ${m.rate}${m.cls ? ' rate-badge-img' : ''}`}
              role="status"
              title={m.label}
            >
              {m.cls ? (
                <>
                  <img src={classIcon(m.cls)} alt="" draggable={false} />
                  <b className="visually-hidden" aria-hidden>
                    {m.mark}
                  </b>
                </>
              ) : (
                <b aria-hidden>{m.mark}</b>
              )}
              <span className="visually-hidden">{m.label}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Coords({ orientation }: { orientation: PieceColor }) {
  const showCoords = useSettings((s) => s.showCoords ?? true);
  if (!showCoords) return null;
  const files = orientation === 'w' ? FILES.split('') : FILES.split('').reverse();
  const ranks = orientation === 'w' ? ['8', '7', '6', '5', '4', '3', '2', '1'] : ['1', '2', '3', '4', '5', '6', '7', '8'];
  return (
    <>
      <div className="cb-coords files" aria-hidden>
        {files.map((f) => (
          <span key={f}>{f}</span>
        ))}
      </div>
      <div className="cb-coords ranks" aria-hidden>
        {ranks.map((r) => (
          <span key={r}>{r}</span>
        ))}
      </div>
    </>
  );
}

/** Клетки с фигурами (Q, R, B, N), которые прямо сейчас находятся под боем фигур соперника. */
function computeThreatenedSquares(pieces: readonly BoardPiece[]): Set<string> {
  const occupied = new Map<string, BoardPiece>();
  for (const p of pieces) occupied.set(p.square, p);
  const attackedByW = new Set<string>();
  const attackedByB = new Set<string>();
  const files = 'abcdefgh';
  const sqOf = (f: number, r: number) => (f >= 0 && f < 8 && r >= 1 && r <= 8 ? `${files[f]}${r}` : null);

  for (const p of pieces) {
    const f = p.square.charCodeAt(0) - 97;
    const r = Number(p.square[1]);
    const out = p.color === 'w' ? attackedByW : attackedByB;
    const addRay = (df: number, dr: number) => {
      for (let step = 1; step < 8; step++) {
        const sq = sqOf(f + df * step, r + dr * step);
        if (!sq) break;
        out.add(sq);
        if (occupied.has(sq)) break;
      }
    };
    if (p.kind === 'p') {
      const dr = p.color === 'w' ? 1 : -1;
      const l = sqOf(f - 1, r + dr);
      const rt = sqOf(f + 1, r + dr);
      if (l) out.add(l);
      if (rt) out.add(rt);
    } else if (p.kind === 'n') {
      for (const [df, dr] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]] as const) {
        const sq = sqOf(f + df, r + dr);
        if (sq) out.add(sq);
      }
    } else if (p.kind === 'k') {
      for (let df = -1; df <= 1; df++) {
        for (let dr = -1; dr <= 1; dr++) {
          if (!df && !dr) continue;
          const sq = sqOf(f + df, r + dr);
          if (sq) out.add(sq);
        }
      }
    } else {
      if (p.kind === 'b' || p.kind === 'q') {
        addRay(1, 1); addRay(1, -1); addRay(-1, 1); addRay(-1, -1);
      }
      if (p.kind === 'r' || p.kind === 'q') {
        addRay(1, 0); addRay(-1, 0); addRay(0, 1); addRay(0, -1);
      }
    }
  }

  const threatened = new Set<string>();
  for (const p of pieces) {
    if (p.kind === 'k') continue;
    const oppAttacks = p.color === 'w' ? attackedByB : attackedByW;
    if (oppAttacks.has(p.square)) threatened.add(p.square);
  }
  return threatened;
}

function Pieces({ set }: { set: PieceSet }) {
  const pieces = useBoardStore((s) => s.pieces);
  const captured = useBoardStore((s) => s.captured);
  const lastMove = useBoardStore((s) => s.lastMove);
  const dropped = useBoardStore((s) => s.dropped);
  const ply = useBoardStore((s) => s.ply);
  const live = useBoardStore((s) => s.live);
  const held = useBoardStore((s) => s.held);
  const promotionOpen = useBoardStore((s) => s.promotion !== null);
  const reduceMotion = useSettings((s) => s.reduceMotion);
  const reduced = isReducedMotion(reduceMotion);
  const animated = set.animated ?? false;

  const threatened = useMemo(() => (animated ? computeThreatenedSquares(pieces) : new Set<string>()), [animated, pieces]);
  const [triumphDonePly, setTriumphDonePly] = useState(-1);
  const triumphSquare = live && captured && lastMove && triumphDonePly !== ply ? lastMove[1] : null;
  useEffect(() => {
    if (!triumphSquare) return;
    const id = window.setTimeout(() => setTriumphDonePly(ply), 1500);
    return () => window.clearTimeout(id);
  }, [triumphSquare, ply]);

  // Ход так и не пришёл (сервер отказал, позиция сменилась) — фигура возвращается на клетку.
  useEffect(() => {
    if (!held || promotionOpen) return;
    const id = window.setTimeout(() => useBoardStore.getState().setHeld(null), HELD_TIMEOUT_MS);
    return () => window.clearTimeout(id);
  }, [held, promotionOpen]);

  const duration = lastMove && !reduced ? arrivalMs(lastMove[0], lastMove[1], dropped) : 0;

  return (
    <div className="cb-pieces" aria-hidden>
      {pieces.map((p) => (
        <Piece
          key={p.id}
          piece={p}
          src={animated ? null : set.src(p.color, p.kind)}
          duration={duration}
          mover={p.square === lastMove?.[1]}
          threatened={threatened.has(p.square)}
          triumph={triumphSquare === p.square}
        />
      ))}
      {captured && lastMove && !reduced && (
        <Vanishing
          key={`${captured.id}-${ply}`}
          piece={captured}
          src={animated ? null : set.src(captured.color, captured.kind)}
          delay={captureDelayMs(lastMove[0], lastMove[1], dropped)}
        />
      )}
    </div>
  );
}

const translate = (x: number, y: number) => `translate(${x * 100}%, ${y * 100}%)`;

/** Одна фигура. Позиция — transform (в долях своей клетки), поэтому перелёт идёт на композиторе. */
const Piece = memo(function Piece({
  piece,
  src,
  duration,
  mover,
  threatened,
  triumph,
}: {
  piece: BoardPiece;
  src: string | null;
  duration: number;
  /** Фигура последнего хода летит поверх остальных. */
  mover: boolean;
  threatened: boolean;
  triumph: boolean;
}) {
  const orientation = useBoardStore((s) => s.orientation);
  const selected = useBoardStore((s) => s.input.selected === piece.square);
  const held = useBoardStore((s) => (s.held?.square === piece.square ? s.held.point : null));
  const drag = useDragStore((s) => (s.dragging === piece.square ? s.point : null));
  const touch = useDragStore((s) => s.touch && s.dragging === piece.square);
  const inCheck = useBoardStore((s) => !s.mated && piece.kind === 'k' && s.checked === piece.color);
  // Мат: король тускнеет, кренится прочь от значка мата и показывает глаза X_X.
  const fallen = useBoardStore((s) => s.mated && piece.kind === 'k' && s.checked === piece.color);
  const { col, row } = squareToView(piece.square, orientation);
  const free = drag ?? held;
  const style = (
    free
      ? { transform: translate(free.x - 0.5, free.y - 0.5), transitionDuration: '0ms' }
      : { transform: translate(col, row), transitionDuration: `${duration}ms`, ...(fallen && { '--fall-delay': `${duration}ms`, '--fall-tilt': col === 0 ? '-9deg' : '9deg' }) }
  ) as CSSProperties;
  const cls = ['cb-piece', selected ? 'lifted' : '', mover ? 'mover' : '', drag ? 'dragging' : '', touch ? 'touch' : '', fallen ? 'fallen' : '']
    .filter(Boolean)
    .join(' ');
  const isSeventhPawn = piece.kind === 'p' && ((piece.color === 'w' && piece.square[1] === '7') || (piece.color === 'b' && piece.square[1] === '2'));
  const animState: PieceAnimState = fallen
    ? 'mate'
    : inCheck
      ? 'check'
      : triumph
        ? 'triumph'
        : selected || !!drag
          ? 'selected'
          : isSeventhPawn
            ? 'excited'
            : threatened
              ? 'threatened'
              : 'idle';
  return (
    <div className={cls} style={style} data-piece={`${piece.color}${piece.kind}`}>
      {src ? <img src={src} alt="" draggable={false} /> : <MonsterPiece color={piece.color} kind={piece.kind} pieceId={piece.id} state={animState} />}
    </div>
  );
});

/** Взятая фигура тает на своей клетке с испуганной мордочкой к прилёту атакующего. */
function Vanishing({ piece, src, delay }: { piece: BoardPiece; src: string | null; delay: number }) {
  const orientation = useBoardStore((s) => s.orientation);
  const { col, row } = squareToView(piece.square, orientation);
  return (
    <div
      className="cb-piece vanishing"
      style={
        {
          '--at': translate(col, row),
          transform: translate(col, row),
          animationDelay: `${delay}ms`,
          animationDuration: `${CAPTURE_FADE_MS}ms`,
        } as CSSProperties
      }
    >
      {src ? <img src={src} alt="" draggable={false} /> : <MonsterPiece color={piece.color} kind={piece.kind} pieceId={piece.id} state="vanishing" />}
    </div>
  );
}

/** Меню превращения прямо над клеткой: колонка из 4 фигур от края доски внутрь (UX/UI §4). */
function Promotion({ set }: { set: PieceSet }) {
  const promotion = useBoardStore((s) => s.promotion);
  const orientation = useBoardStore((s) => s.orientation);
  if (!promotion) return null;
  const { col, row } = squareToView(promotion.to, orientation);
  const fromBottom = row === 7;
  return (
    <>
      <PromotionBackdrop onCancel={cancelPromotion} />
      <div
        className={`cb-promo-anchor${fromBottom ? ' bottom' : ''}`}
        style={{ '--promo-x': `calc(var(--inset) + (100% - 2 * var(--inset)) * ${col / 8})` } as CSSProperties}
      >
        <PromotionPicker
          color={promotion.color}
          onPick={(p) => useBoardStore.getState().answerPromotion(p)}
          onCancel={cancelPromotion}
          pieceSrc={(kind) => set.src(promotion.color, kind)}
        />
      </div>
    </>
  );
}

function cancelPromotion() {
  useBoardStore.getState().answerPromotion(null);
}
