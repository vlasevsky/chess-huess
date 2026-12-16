import { create } from 'zustand';
import { applyUci, initialPieces, type BoardPiece, type PieceColor } from './boardState';
import { DEMO_MOVES } from './demoGame';
import { wasDropped } from './drop';
import { DROP_IMPACT_DELAY, impactDelay } from './motion';

export type CameraPreset = 'player' | 'top';

/** Ход для сцены: UCI + SAN (по SAN видно шах и мат). */
export type SceneMove = readonly [uci: string, san: string];

export interface SceneInput {
  /** Выбранная клетка (своя фигура). */
  selected: string | null;
  /** Клетки, куда можно сходить выбранной фигурой. */
  targets: string[];
}

interface SceneState {
  generation: number;
  ply: number;
  pieces: BoardPiece[];
  /** Фигура, взятая последним ходом: сцена доигрывает её «рассыпание». */
  captured: BoardPiece | null;
  /** Через сколько секунд атакующий долетит до взятой фигуры. */
  captureDelay: number;
  /** Клетка, откуда пришёл атакующий. */
  captureFrom: string;
  lastSan: string | null;
  /** Клетки последнего хода — подсветка. */
  lastMove: [from: string, to: string] | null;
  /** Цвет короля под шахом (по SAN последнего хода). */
  checked: PieceColor | null;
  mated: boolean;
  playing: boolean;
  camera: CameraPreset;
  /** Чьими глазами смотрим: белые внизу или чёрные. */
  orientation: PieceColor;
  input: SceneInput;
  /** Клик по клетке доски (ставит экран игры; в демо — null). */
  onSquare: ((square: string) => void) | null;

  /** Следующий ход демо-партии. */
  step: () => void;
  reset: () => void;
  togglePlay: () => void;
  setCamera: (preset: CameraPreset) => void;
  setOrientation: (color: PieceColor) => void;

  /** Анимированно сыграть ход. */
  playMove: (move: SceneMove) => void;
  /** Мгновенно поставить позицию после списка ходов от начальной (восстановление партии). */
  loadMoves: (moves: readonly SceneMove[]) => void;
  setInput: (input: SceneInput) => void;
  setOnSquare: (handler: ((square: string) => void) | null) => void;
}

const NO_INPUT: SceneInput = { selected: null, targets: [] };

const fresh = (generation: number) => ({
  generation,
  ply: 0,
  pieces: initialPieces(generation),
  captured: null,
  captureDelay: 0,
  captureFrom: 'a1',
  lastSan: null,
  lastMove: null,
  checked: null,
  mated: false,
  input: NO_INPUT,
});

/** Белые ходят на чётных полуходах (0, 2, …), шах получает соперник. */
function flags(ply: number, san: string) {
  const victim: PieceColor = ply % 2 === 0 ? 'b' : 'w';
  const check = san.endsWith('+') || san.endsWith('#');
  return { checked: check ? victim : null, mated: san.endsWith('#') };
}

export const useSceneStore = create<SceneState>((set, get) => ({
  ...fresh(0),
  playing: true,
  camera: 'player',
  orientation: 'w',
  onSquare: null,

  step: () => {
    const move = DEMO_MOVES[get().ply];
    if (move) get().playMove(move);
  },
  reset: () => set((s) => fresh(s.generation + 1)),
  togglePlay: () => set((s) => ({ playing: !s.playing })),
  setCamera: (camera) => set({ camera }),
  setOrientation: (orientation) => set({ orientation }),

  playMove: ([uci, san]) => {
    const { ply, pieces } = get();
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const result = applyUci(pieces, uci);
    set({
      ply: ply + 1,
      pieces: result.pieces,
      captured: result.captured,
      // Брошенная мышью фигура уже над жертвой — удар сразу.
      captureDelay: wasDropped(from, to) ? DROP_IMPACT_DELAY : impactDelay(from, to),
      captureFrom: from,
      lastSan: san,
      lastMove: [from, to],
      ...flags(ply, san),
      input: NO_INPUT,
    });
  },

  loadMoves: (moves) => {
    const generation = get().generation + 1;
    let pieces = initialPieces(generation);
    for (const [uci] of moves) pieces = applyUci(pieces, uci).pieces;
    const last = moves.at(-1);
    set({
      ...fresh(generation),
      ply: moves.length,
      pieces,
      lastSan: last?.[1] ?? null,
      lastMove: last ? [last[0].slice(0, 2), last[0].slice(2, 4)] : null,
      ...(last ? flags(moves.length - 1, last[1]) : {}),
    });
  },

  setInput: (input) => set({ input }),
  setOnSquare: (onSquare) => set({ onSquare }),
}));

export const DEMO_LENGTH = DEMO_MOVES.length;
