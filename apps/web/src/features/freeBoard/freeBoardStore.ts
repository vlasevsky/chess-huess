import { createGame, lookupOpening, type ChessGame } from '@chess/chess-core';
import type { EndReason } from '@chess/contract';
import { create } from 'zustand';
import type { PieceColor } from '@/components/board/game/boardState';
import { useBoardStore, type BoardMove } from '@/components/board/game/boardStore';
import { applyClick } from '@/features/game/moveHint';
import { choosePromotion } from '@/features/game/promotion';
import { clickSquare, EMPTY_INPUT } from '@/features/online/moveInput';

/** Линия ходов от начальной позиции: на доске первые `ply` полуходов, остальное ждёт «Вперёд». */
interface Line {
  moves: readonly BoardMove[];
  ply: number;
}

/**
 * Свободная доска на главной (CHE-256): ходы за обе стороны, пока игрок выбирает соперника.
 * Живёт только в памяти и только пока открыта главная: ни сохранений, ни истории, ни наград.
 * Каждое действие само двигает общую доску (`boardStore`), поэтому рассинхрона между ними нет.
 */
interface FreeBoardState extends Line {
  /** Игрок уже ходил: вместо подсказки — очередь хода и кнопки. */
  touched: boolean;
  /** Линия до «Собрать фигуры»: «Вернуть позицию» доступна до следующего хода. */
  cleared: Line | null;
  /** Сторона внизу. null — по цвету из настроек партии; после первого хода меняется только кнопкой. */
  orientation: PieceColor | null;

  /** Вход на главную: стартовая позиция, даже если есть незаконченная партия (её открывает «Продолжить»). */
  open: () => void;
  /** Уход с главной: общая доска возвращается следующему экрану чистой. */
  close: () => void;
  /** Ход стороны, чья очередь. false — нелегальный. */
  move: (uci: string) => boolean;
  back: () => void;
  forward: () => void;
  /** Выбор хода в истории: позиция после `ply` полуходов. Продолжение ждёт, пока не сделан другой ход. */
  goTo: (ply: number) => void;
  clear: () => void;
  restore: () => void;
  flip: () => void;
}

const FRESH = { moves: [] as readonly BoardMove[], ply: 0, touched: false, cleared: null, orientation: null };

const show = ({ moves, ply }: Line) => useBoardStore.getState().loadMoves(moves.slice(0, ply));

/** Правила в текущей позиции: линия проигрывается целиком, поэтому права рокировки и взятия на проходе точные. */
export function rulesAt({ moves, ply }: Line): ChessGame {
  const rules = createGame();
  for (const [uci] of moves.slice(0, ply)) rules.move(uci);
  return rules;
}

export const useFreeBoard = create<FreeBoardState>((set, get) => ({
  ...FRESH,

  open: () => {
    set(FRESH);
    useBoardStore.getState().setMarks([]);
    show(get());
  },
  close: () => {
    const board = useBoardStore.getState();
    board.setOnSquare(null);
    board.reset();
    set(FRESH);
  },

  move: (uci) => {
    const s = get();
    const made = rulesAt(s).move(uci);
    if (!made) return false;
    const next: BoardMove = [made.uci, made.san];
    const board = useBoardStore.getState();
    set({
      moves: [...s.moves.slice(0, s.ply), next],
      ply: s.ply + 1,
      touched: true,
      cleared: null,
      orientation: s.orientation ?? board.orientation,
    });
    board.playMove(next);
    return true;
  },
  back: () => {
    if (get().ply === 0) return;
    set((s) => ({ ply: s.ply - 1 }));
    show(get());
  },
  forward: () => {
    const { moves, ply } = get();
    const next = moves[ply];
    if (!next) return;
    set({ ply: ply + 1 });
    useBoardStore.getState().playMove(next);
  },
  goTo: (ply) => {
    const s = get();
    if (ply === s.ply || ply < 0 || ply > s.moves.length) return;
    if (ply === s.ply + 1) return s.forward();
    set({ ply });
    show(get());
  },
  clear: () => {
    const { moves, ply } = get();
    if (moves.length === 0) return;
    set({ moves: [], ply: 0, cleared: { moves, ply } });
    show(get());
  },
  restore: () => {
    const { cleared } = get();
    if (!cleared) return;
    set({ ...cleared, cleared: null });
    show(get());
  },
  flip: () => set((s) => ({ orientation: (s.orientation ?? useBoardStore.getState().orientation) === 'w' ? 'b' : 'w' })),
}));

/** Клик, касание или бросок фигуры — общий путь `boardStore.onSquare`; ходит сторона, чья очередь. */
export function onFreeSquare(square: string, drop?: boolean) {
  const s = useFreeBoard.getState();
  const rules = rulesAt(s);
  const turn = rules.turn();
  const r = clickSquare(rules, turn, useBoardStore.getState().input, square, drop);
  applyClick(r, turn);
  if (r.kind === 'move') s.move(r.uci);
  if (r.kind === 'promote') void promote(r.from, r.to, turn);
}

async function promote(from: string, to: string, color: PieceColor) {
  const { moves, ply } = useFreeBoard.getState();
  const piece = await choosePromotion({ from, to, color });
  useBoardStore.getState().setInput(EMPTY_INPUT);
  const now = useFreeBoard.getState();
  // Пока меню открыто, позицию могли откатить или уйти с главной.
  if (piece && now.moves === moves && now.ply === ply) now.move(from + to + piece);
}

const DRAW: Partial<Record<EndReason, string>> = {
  insufficient_material: 'Ничья: мало фигур',
  threefold: 'Ничья: повторение',
  fifty_moves: 'Ничья: 50 ходов',
};

/** Чья очередь или чем кончилось: «Ход чёрных», «Шах! Ход белых», «Мат. Победа белых», «Пат. Ничья». */
export function freeBoardStatus(line: Line): string {
  const rules = rulesAt(line);
  const { over, result, reason, inCheck } = rules.status();
  if (reason === 'checkmate') return `Мат. Победа ${result === '1-0' ? 'белых' : 'чёрных'}`;
  if (reason === 'stalemate') return 'Пат. Ничья';
  if (over) return (reason && DRAW[reason]) ?? 'Ничья';
  return `${inCheck ? 'Шах! ' : ''}Ход ${rules.turn() === 'w' ? 'белых' : 'чёрных'}`;
}

export interface FreeOpening {
  /** Последнее узнанное название. null — ни одной позиции линии в базе нет. */
  name: string | null;
  /** Позиция на доске есть в базе. false — название осталось от более раннего хода. */
  known: boolean;
}

/**
 * Дебют после каждого полухода линии (индекс 0 — после первого) по базе CHE-95. Без движка: только сравнение позиций
 * с книгой, поэтому перестановка ходов приводит к тому же названию.
 */
export function freeOpenings(moves: readonly BoardMove[]): FreeOpening[] {
  const rules = createGame();
  let name: string | null = null;
  return moves.map(([uci]) => {
    rules.move(uci);
    const hit = lookupOpening(rules.fen());
    name = hit?.name ?? name;
    return { name, known: hit !== null };
  });
}
