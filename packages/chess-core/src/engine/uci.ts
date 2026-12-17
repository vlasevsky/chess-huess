// Разбор вывода UCI-движка. Чистые функции без состояния — тестируются без Stockfish.
import type { Eval, UCI } from '@chess/contract';

export interface UciInfo {
  depth: number;
  multipv: number;
  /** Оценка со стороны того, кто ходит (так её отдаёт UCI). */
  score: Eval;
  /** `lowerbound`/`upperbound` — промежуточная граница, не точная оценка. */
  bound: boolean;
  pv: UCI[];
}

/** Разбирает строку `info ... score ... pv ...`; для прочих строк — null. */
export function parseInfo(line: string): UciInfo | null {
  if (!line.startsWith('info ')) return null;
  const t = line.split(/\s+/);
  let depth = -1;
  let multipv = 1;
  let score: Eval | null = null;
  let bound = false;
  let pv: UCI[] = [];
  for (let i = 1; i < t.length; i++) {
    const k = t[i];
    if (k === 'string') return null;
    if (k === 'depth') depth = Number(t[++i]);
    else if (k === 'multipv') multipv = Number(t[++i]);
    else if (k === 'score') {
      const type = t[++i];
      const value = Number(t[++i]);
      if ((type === 'cp' || type === 'mate') && Number.isFinite(value)) score = { type, value };
      if (t[i + 1] === 'lowerbound' || t[i + 1] === 'upperbound') {
        bound = true;
        i++;
      }
    } else if (k === 'pv') {
      pv = t.slice(i + 1).filter(Boolean);
      break;
    }
  }
  if (depth < 0 || !score) return null;
  return { depth, multipv, score, bound, pv };
}

/** Разбирает `bestmove e2e4 [ponder e7e5]`. Для `bestmove (none)` — null в `move`. */
export function parseBestMove(line: string): { move: UCI | null } | null {
  const m = /^bestmove\s+(\S+)/.exec(line);
  if (!m) return null;
  const mv = m[1]!;
  return { move: mv === '(none)' || mv === '0000' ? null : mv };
}

/** Переводит оценку со стороны ходящего в оценку со стороны белых (как в контракте). */
export function toWhitePov(score: Eval, sideToMove: 'w' | 'b'): Eval {
  if (sideToMove === 'w') return score;
  return { type: score.type, value: score.value === 0 ? 0 : -score.value };
}
