// Взятые фигуры и материальный перевес по позиции (UX/UI §3.3). Владелец: Frontend.
import type { Color, FEN } from '@chess/contract';
import { START_FEN } from './rules';

/** Фигура, которую можно взять (короля не берут). */
export type CapturedPiece = 'p' | 'n' | 'b' | 'r' | 'q';

/** Классическая стоимость фигур в пешках. */
export const PIECE_VALUES: Record<CapturedPiece, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };

/** От дешёвых к дорогим: в таком порядке фигуры стоят на плашке. */
const ORDER: readonly CapturedPiece[] = ['p', 'n', 'b', 'r', 'q'];

export interface Material {
  /** Фигуры соперника, которые взяла сторона `c`, от пешек к ферзю. */
  captured: Record<Color, CapturedPiece[]>;
  /** Перевес стороны по сумме стоимости фигур на доске; у отстающей — 0. */
  advantage: Record<Color, number>;
}

type Counts = Record<Color, Record<CapturedPiece, number>>;

function count(fen: FEN): Counts {
  const c: Counts = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
  for (const ch of fen.split(' ')[0] ?? '') {
    const kind = ch.toLowerCase() as CapturedPiece;
    if (kind in PIECE_VALUES) c[ch === kind ? 'b' : 'w'][kind]++;
  }
  return c;
}

const points = (c: Record<CapturedPiece, number>) => ORDER.reduce((s, k) => s + c[k] * PIECE_VALUES[k], 0);

/**
 * Взятые фигуры и перевес — только по позиции, без истории ходов: одинаково после
 * перезагрузки, реконнекта и в любом режиме.
 *
 * Взятое = чего не хватает против начальной позиции. Превращение: лишние ферзи,
 * ладьи и т. п. сверх начальных — это бывшие пешки, их пешки не считаются взятыми.
 * Перевес считается по всем фигурам на доске, поэтому превращение в нём учтено.
 */
export function materialOf(fen: FEN, initialFen: FEN = START_FEN): Material {
  const now = count(fen);
  const start = count(initialFen);
  const lost = (side: Color): CapturedPiece[] => {
    const promoted = ORDER.slice(1).reduce((s, k) => s + Math.max(0, now[side][k] - start[side][k]), 0);
    const out: CapturedPiece[] = [];
    for (const k of ORDER) {
      const missing = start[side][k] - now[side][k] - (k === 'p' ? promoted : 0);
      for (let i = 0; i < missing; i++) out.push(k);
    }
    return out;
  };
  const diff = points(now.w) - points(now.b);
  return {
    captured: { w: lost('b'), b: lost('w') },
    advantage: { w: Math.max(0, diff), b: Math.max(0, -diff) },
  };
}
