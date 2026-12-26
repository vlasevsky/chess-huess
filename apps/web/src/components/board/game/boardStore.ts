import type { Promotion } from '@chess/chess-core';
import type { MoveClass } from '@chess/contract';
import { create } from 'zustand';
import { applyUci, initialPieces, type BoardPiece, type PieceColor } from './boardState';
import { emitBoardMove } from './boardEvents';
import { clearDropped, isDropPending, markDropped, wasDropped } from './drop';
import { arrivalMs } from './motion';
import { useSettings } from '@/features/settings/settingsStore';
import { playChessSound } from '@/features/sound/sounds';

/** Ход для доски: UCI + SAN (по SAN видно шах и мат). */
export type BoardMove = readonly [uci: string, san: string];

export interface BoardInput {
  /** Выбранная клетка (своя фигура). */
  selected: string | null;
  /** Клетки, куда можно сходить выбранной фигурой. */
  targets: string[];
  /** Выбор для предхода (чужая очередь): цели по геометрии, подсветка янтарная. */
  premove?: boolean;
}

/**
 * Бейдж оценки над клеткой (CHE-44, «Проверка хода»). Доска только рисует его;
 * что и когда показывать, решает экран. `rate` — имя токена `--rate-*`.
 */
export interface BoardMark {
  /** Уникален в пределах партии: смена ключа проигрывает появление заново. */
  key: string;
  square: string;
  mark: string;
  label: string;
  rate: string;
  /** Класс хода из 11 классов для графического бейджа темы «Зал Мастера». */
  cls?: MoveClass;
}

/** Ход пешки на последнюю горизонталь ждёт выбора фигуры. */
export interface PromotionRequest {
  from: string;
  to: string;
  color: PieceColor;
}

export type SquareHandler = (square: string, drop?: boolean) => void;

interface BoardState {
  generation: number;
  ply: number;
  pieces: BoardPiece[];
  /** Фигура, взятая последним ходом: доска доигрывает её исчезновение. */
  captured: BoardPiece | null;
  /**
   * Брошенная мышью фигура висит в точке отпускания (в клетках окна доски), пока доска
   * не сыграет ход: так она садится с места, а не летит назад и снова вперёд.
   */
  held: { square: string; point: { x: number; y: number } } | null;
  /** Последний ход брошен мышью: фигура уже над клеткой, нужна короткая посадка, а не перелёт. */
  dropped: boolean;
  lastSan: string | null;
  /** Клетки последнего хода — подсветка. */
  lastMove: [from: string, to: string] | null;
  /** Цвет короля под шахом (по SAN последнего хода). */
  checked: PieceColor | null;
  mated: boolean;
  /**
   * Последний ход сыгран вживую (`playMove`): доска проигрывает его VFX. После `loadMoves`
   * (восстановление, реконнект) — false: позиция встаёт сразу, без эффектов (3D* §4).
   */
  live: boolean;
  /**
   * Чьими глазами смотрим: 'w' — белые внизу, 'b' — доска развёрнута на 180°.
   * Экраны задают её пропом `orientation` у `GameBoard`; кнопка «Перевернуть» — через setOrientation.
   */
  orientation: PieceColor;
  input: BoardInput;
  /**
   * Почему хода не будет (CHE-282). Показывает экран, доска только хранит: подсказку убирают следующее
   * действие, ход, Esc и `HINT_MS`. `id` новый у каждой, чтобы повтор был заметен.
   */
  hint: { id: number; text: string } | null;
  /** Клик по клетке доски (ставит экран игры; в демо — null). `drop` — на неё бросили фигуру, и ход недопустим. */
  onSquare: SquareHandler | null;
  /** Открытое меню превращения над клеткой `to` (одно на доску). */
  promotion: PromotionRequest | null;
  /**
   * Запланированный предход (CHE-62). Переживает ход соперника; сбрасывается при загрузке
   * позиции целиком (восстановление, реконнект) и при сбросе доски.
   */
  premove: readonly [from: string, to: string] | null;
  /** Бейджи оценки над клетками. */
  marks: readonly BoardMark[];

  /** Начальная позиция, без ввода и меню (уход с экрана партии). */
  reset: () => void;
  setOrientation: (color: PieceColor) => void;

  /** Анимированно сыграть ход. */
  playMove: (move: BoardMove) => void;
  /** Мгновенно поставить позицию после списка ходов от начальной (восстановление партии или просмотр истории). */
  loadMoves: (moves: readonly BoardMove[], opts?: { keepPremove?: boolean }) => void;
  /** Мгновенно поставить произвольную позицию по FEN (например, для ежедневных задач) и применить ходы. */
  loadFen: (fen: string, moves?: readonly BoardMove[]) => void;
  setInput: (input: BoardInput) => void;
  setHeld: (held: BoardState['held']) => void;
  setHint: (text: string | null) => void;
  /** Снять выбор и подсказку (Esc). */
  clearInput: () => void;
  setOnSquare: (handler: SquareHandler | null) => void;
  setPremove: (premove: BoardState['premove']) => void;
  setMarks: (marks: readonly BoardMark[]) => void;
  /** Снять предход и выбор под него (ПКМ, Esc). false — снимать было нечего. */
  cancelPremove: () => boolean;
  /**
   * Показать меню превращения над клеткой. Промис отдаёт выбранную фигуру
   * или null, если ход отменён (клик мимо, Esc, сброс доски).
   */
  askPromotion: (request: PromotionRequest) => Promise<Promotion | null>;
  /** Ответ меню превращения: фигура или null (отмена хода). */
  answerPromotion: (piece: Promotion | null) => void;
}

/** Ожидающий ответа запрос превращения (вне стора: функции не сериализуем в состояние). */
let promotionResolve: ((piece: Promotion | null) => void) | null = null;

function settlePromotion(piece: Promotion | null) {
  const resolve = promotionResolve;
  promotionResolve = null;
  resolve?.(piece);
}

const NO_INPUT: BoardInput = { selected: null, targets: [] };

const fresh = (generation: number) => ({
  generation,
  ply: 0,
  pieces: initialPieces(generation),
  captured: null,
  dropped: false,
  held: null,
  lastSan: null,
  lastMove: null,
  checked: null,
  mated: false,
  live: false,
  input: NO_INPUT,
  hint: null,
  promotion: null,
  premove: null,
});

/** Белые ходят на чётных полуходах (0, 2, …), шах получает соперник. */
function flags(ply: number, san: string) {
  const victim: PieceColor = ply % 2 === 0 ? 'b' : 'w';
  const check = san.endsWith('+') || san.endsWith('#');
  return { checked: check ? victim : null, mated: san.endsWith('#') };
}

export const useBoardStore = create<BoardState>((set, get) => ({
  ...fresh(0),
  orientation: 'w',
  onSquare: null,
  // Не в fresh(): бейджи задаёт экран, `loadMoves` (реконнект) их не трогает.
  marks: [],

  reset: () => {
    settlePromotion(null);
    set((s) => ({ ...fresh(s.generation + 1), marks: [] }));
  },
  setOrientation: (orientation) => set({ orientation }),

  playMove: ([uci, san]) => {
    settlePromotion(null);
    const { ply, pieces } = get();
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const result = applyUci(pieces, uci);
    const dropped = wasDropped(from, to);
    const flagged = flags(ply, san);
    set({
      ply: ply + 1,
      pieces: result.pieces,
      captured: result.captured,
      // Брошенная мышью фигура уже над клеткой — только короткая посадка.
      dropped,
      held: null,
      lastSan: san,
      lastMove: [from, to],
      ...flagged,
      live: true,
      input: NO_INPUT,
      hint: null,
      promotion: null,
    });
    emitBoardMove({
      ply: ply + 1,
      from,
      to,
      san,
      capture: result.captured !== null,
      castle: result.moved.length === 2,
      promotion: uci.length > 4,
      check: flagged.checked !== null,
      mate: flagged.mated,
      landsInMs: arrivalMs(from, to, dropped),
    });
    playChessSound(
      flagged.mated
        ? 'mate'
        : flagged.checked !== null
          ? 'check'
          : result.captured !== null
            ? 'capture'
            : result.moved.length === 2
              ? 'castle'
              : 'move',
    );
  },

  loadMoves: (moves, opts) => {
    settlePromotion(null);
    const prevPremove = opts?.keepPremove ? get().premove : null;
    const generation = get().generation + 1;
    let pieces = initialPieces(generation);
    for (const [uci] of moves) pieces = applyUci(pieces, uci).pieces;
    const last = moves.at(-1);
    set({
      ...fresh(generation),
      ply: moves.length,
      pieces,
      premove: prevPremove,
      lastSan: last?.[1] ?? null,
      lastMove: last ? [last[0].slice(0, 2), last[0].slice(2, 4)] : null,
      ...(last ? flags(moves.length - 1, last[1]) : {}),
    });
  },

  loadFen: (fen, moves = []) => {
    settlePromotion(null);
    const generation = get().generation + 1;
    const rows = fen.split(' ')[0]?.split('/') ?? [];
    let pieces: BoardPiece[] = [];
    let seq = 0;
    for (let r = 0; r < rows.length; r++) {
      let col = 0;
      for (const ch of rows[r]!) {
        const n = Number(ch);
        if (n >= 1 && n <= 8) {
          col += n;
        } else {
          const color: PieceColor = ch === ch.toUpperCase() ? 'w' : 'b';
          const kind = ch.toLowerCase() as BoardPiece['kind'];
          const square = `${String.fromCharCode(97 + col)}${8 - r}`;
          pieces.push({ id: `${generation}-${color}${kind}-${seq++}`, color, kind, square });
          col += 1;
        }
      }
    }
    for (const [uci] of moves) pieces = applyUci(pieces, uci).pieces;
    const last = moves.at(-1);
    const startBlack = fen.split(' ')[1] === 'b';
    const lastPly = moves.length - 1 + (startBlack ? 1 : 0);
    set({
      ...fresh(generation),
      ply: moves.length,
      pieces,
      lastSan: last?.[1] ?? null,
      lastMove: last ? [last[0].slice(0, 2), last[0].slice(2, 4)] : null,
      ...(last ? flags(lastPly, last[1]) : {}),
    });
  },

  setInput: (input) => set({ input }),
  setHeld: (held) => set({ held }),
  setHint: (text) => set((s) => ({ hint: text ? { id: (s.hint?.id ?? 0) + 1, text } : null })),
  clearInput: () => set({ input: NO_INPUT, hint: null }),
  setOnSquare: (onSquare) => set(onSquare ? { onSquare } : { onSquare, hint: null }),
  setPremove: (premove) => set({ premove }),
  setMarks: (marks) => set({ marks }),
  cancelPremove: () => {
    const { premove, input } = get();
    if (!premove && !input.premove) return false;
    set({ premove: null, input: input.premove ? NO_INPUT : input });
    return true;
  },

  askPromotion: (request) => {
    settlePromotion(null); // предыдущее меню, если было, отменяется
    set({ promotion: request });
    return new Promise((resolve) => {
      promotionResolve = resolve;
    });
  },
  answerPromotion: (piece) => {
    const request = get().promotion;
    // Пешку бросили на клетку превращения и она висела над ней, пока открыто меню:
    // выбор фигуры — посадка с места (отметка дропа обновляется, сколько бы ни думали),
    // отмена — пешка возвращается на исходную клетку.
    if (request && isDropPending(request.from, request.to)) {
      if (piece) markDropped(request.from, request.to);
      else clearDropped();
    }
    set(piece ? { promotion: null } : { promotion: null, held: null });
    settlePromotion(piece);
  },
}));

// «Уменьшить анимации» переключили посреди партии: эффекты прошлого хода не проигрываются заново (CHE-283).
useSettings.subscribe((s, prev) => {
  if (s.reduceMotion !== prev.reduceMotion) useBoardStore.setState({ live: false, captured: null });
});
