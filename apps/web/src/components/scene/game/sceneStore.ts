import { create } from 'zustand';
import { applyUci, initialPieces, type BoardPiece, type PieceColor } from './boardState';
import { DEMO_MOVES } from './demoGame';
import { impactDelay } from './motion';

export type CameraPreset = 'player' | 'top';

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
  /** Цвет короля под шахом (по SAN последнего хода). */
  checked: PieceColor | null;
  mated: boolean;
  playing: boolean;
  camera: CameraPreset;
  step: () => void;
  reset: () => void;
  togglePlay: () => void;
  setCamera: (preset: CameraPreset) => void;
}

const fresh = (generation: number) => ({
  generation,
  ply: 0,
  pieces: initialPieces(generation),
  captured: null,
  captureDelay: 0,
  captureFrom: 'a1',
  lastSan: null,
  checked: null,
  mated: false,
});

export const useSceneStore = create<SceneState>((set, get) => ({
  ...fresh(0),
  playing: true,
  camera: 'player',
  step: () => {
    const { ply, pieces } = get();
    const move = DEMO_MOVES[ply];
    if (!move) return;
    const [uci, san] = move;
    const result = applyUci(pieces, uci);
    // Белые ходят на чётных полуходах (0, 2, ...), шах получает соперник.
    const victim: PieceColor = ply % 2 === 0 ? 'b' : 'w';
    const check = san.endsWith('+') || san.endsWith('#');
    set({
      ply: ply + 1,
      pieces: result.pieces,
      captured: result.captured,
      captureDelay: impactDelay(uci.slice(0, 2), uci.slice(2, 4)),
      captureFrom: uci.slice(0, 2),
      lastSan: san,
      checked: check ? victim : null,
      mated: san.endsWith('#'),
    });
  },
  reset: () => set((s) => fresh(s.generation + 1)),
  togglePlay: () => set((s) => ({ playing: !s.playing })),
  setCamera: (camera) => set({ camera }),
}));

export const DEMO_LENGTH = DEMO_MOVES.length;
