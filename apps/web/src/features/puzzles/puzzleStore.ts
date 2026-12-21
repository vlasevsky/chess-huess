import type { Analysis, Color, FEN, SAN, UCI } from '@chess/contract';
import type { ReviewGame } from '@/features/review/model';
import { sanOf } from '@/features/review/model';

export const PUZZLES_KEY = 'chess.puzzles.v1';
const MAX_PUZZLES = 60;
const PUZZLE_CLASSES = new Set(['blunder', 'mistake', 'miss'] as const);

export interface UserPuzzle {
  id: string;
  fen: FEN;
  color: Color;
  playedUci: UCI;
  playedSan: SAN;
  bestUci: UCI;
  bestSan: SAN;
  classification: 'blunder' | 'mistake' | 'miss';
  createdAt: string;
  solved: boolean;
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

const listeners = new Set<() => void>();
const EMPTY: readonly UserPuzzle[] = [];
let cacheRaw = '';
let cacheList: readonly UserPuzzle[] = EMPTY;

function notify() {
  cacheRaw = '';
  for (const fn of listeners) fn();
}

export function readPuzzles(): UserPuzzle[] {
  const st = safeStorage();
  if (!st) return [];
  try {
    const raw = st.getItem(PUZZLES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as UserPuzzle[]) : [];
  } catch {
    return [];
  }
}

export function getPuzzlesSnapshot(): readonly UserPuzzle[] {
  const st = safeStorage();
  if (!st) return EMPTY;
  const raw = st.getItem(PUZZLES_KEY) ?? '';
  if (raw !== cacheRaw) {
    cacheRaw = raw;
    const list = readPuzzles();
    cacheList = list.length ? list : EMPTY;
  }
  return cacheList;
}

export function getServerPuzzlesSnapshot(): readonly UserPuzzle[] {
  return EMPTY;
}

export function subscribePuzzles(fn: () => void): () => void {
  listeners.add(fn);
  if (typeof window === 'undefined') return () => void listeners.delete(fn);
  window.addEventListener('storage', fn);
  return () => {
    listeners.delete(fn);
    window.removeEventListener('storage', fn);
  };
}

/** Извлекает до 3 лучших тактических задач из ошибок завершённого разбора партии. */
export function savePuzzlesFromAnalysis(game: ReviewGame, analysis: Analysis, myColor?: Color | null): void {
  const st = safeStorage();
  if (!st) return;
  const existing = readPuzzles();
  const seenFens = new Set(existing.map((p) => p.fen.split(' ').slice(0, 4).join(' ')));
  const added: UserPuzzle[] = [];

  for (let i = 0; i < analysis.moves.length; i++) {
    if (added.length >= 3) break;
    const m = analysis.moves[i]!;
    const ply = game.plies[i];
    if (!ply || ply.ply < 4) continue;
    if (myColor && ply.color !== myColor) continue;
    if (!PUZZLE_CLASSES.has(m.classification as 'blunder' | 'mistake' | 'miss')) continue;
    if (!m.bestMove || m.bestMove === ply.uci) continue;
    const bestSan = sanOf(ply.fenBefore, m.bestMove);
    if (!bestSan) continue;
    const fenKey = ply.fenBefore.split(' ').slice(0, 4).join(' ');
    if (seenFens.has(fenKey)) continue;
    seenFens.add(fenKey);
    added.push({
      id: `${Date.now()}-${ply.ply}-${m.bestMove}`,
      fen: ply.fenBefore,
      color: ply.color,
      playedUci: ply.uci,
      playedSan: ply.san,
      bestUci: m.bestMove,
      bestSan,
      classification: m.classification as 'blunder' | 'mistake' | 'miss',
      createdAt: new Date().toISOString(),
      solved: false,
    });
  }

  if (added.length === 0) return;
  const next = [...added, ...existing].slice(0, MAX_PUZZLES);
  try {
    st.setItem(PUZZLES_KEY, JSON.stringify(next));
    notify();
  } catch {
    // ignore storage errors
  }
}

export function markPuzzleSolved(id: string): void {
  const st = safeStorage();
  if (!st) return;
  const list = readPuzzles();
  const next = list.map((p) => (p.id === id ? { ...p, solved: true } : p));
  try {
    st.setItem(PUZZLES_KEY, JSON.stringify(next));
    notify();
  } catch {
    // ignore
  }
}
