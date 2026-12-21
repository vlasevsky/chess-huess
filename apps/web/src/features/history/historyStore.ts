import { createGame, openingTimeline, START_FEN } from '@chess/chess-core';
import type { AiLevel, AvatarId, Color, EndReason, FEN, GameResult, UCI } from '@chess/contract';

export const HISTORY_KEY = 'chess.history.v1';
const MAX_HISTORY = 50;

export interface HistoryPlayer {
  name: string;
  avatar: AvatarId | { aiLevel: AiLevel };
}

export interface HistoryEntry {
  id: string;
  mode: 'ai' | 'online';
  playedAt: string;
  me: Color;
  white: HistoryPlayer;
  black: HistoryPlayer;
  result: GameResult;
  endReason: EndReason | null;
  ucis: UCI[];
  initialFen: FEN;
  meta: string;
  opening?: string;
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

const listeners = new Set<() => void>();
const EMPTY: readonly HistoryEntry[] = [];
let cacheRaw = '';
let cacheList: readonly HistoryEntry[] = EMPTY;

function notify() {
  cacheRaw = '';
  for (const fn of listeners) fn();
}

export function readHistory(): HistoryEntry[] {
  const st = safeStorage();
  if (!st) return [];
  try {
    const raw = st.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as HistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export function getHistorySnapshot(): readonly HistoryEntry[] {
  const st = safeStorage();
  if (!st) return EMPTY;
  const raw = st.getItem(HISTORY_KEY) ?? '';
  if (raw !== cacheRaw) {
    cacheRaw = raw;
    const list = readHistory();
    cacheList = list.length ? list : EMPTY;
  }
  return cacheList;
}

export function getServerHistorySnapshot(): readonly HistoryEntry[] {
  return EMPTY;
}

export function subscribeHistory(fn: () => void): () => void {
  listeners.add(fn);
  if (typeof window === 'undefined') return () => void listeners.delete(fn);
  window.addEventListener('storage', fn);
  return () => {
    listeners.delete(fn);
    window.removeEventListener('storage', fn);
  };
}

/** Вычисляет итоговое название дебюта для списка истории. */
function detectOpeningLabel(ucis: readonly UCI[], initialFen: FEN): string | undefined {
  if (initialFen !== START_FEN || ucis.length === 0) return undefined;
  const g = createGame(initialFen);
  const fens: FEN[] = [];
  for (const u of ucis.slice(0, 20)) {
    if (!g.move(u)) break;
    fens.push(g.fen());
  }
  const { chain } = openingTimeline(fens);
  if (chain.length === 0) return undefined;
  const last = chain[chain.length - 1]!;
  return `${last.eco} ${last.name}`;
}

/** Сохранить завершённую партию в локальную историю (дедупликация по id). */
export function recordHistoryGame(entry: Omit<HistoryEntry, 'playedAt' | 'opening'>): void {
  if (entry.ucis.length < 3) return;
  const st = safeStorage();
  if (!st) return;
  const list = readHistory();
  if (list.some((x) => x.id === entry.id)) return;
  const opening = detectOpeningLabel(entry.ucis, entry.initialFen);
  const full: HistoryEntry = {
    ...entry,
    playedAt: new Date().toISOString(),
    ...(opening ? { opening } : {}),
  };
  const next = [full, ...list].slice(0, MAX_HISTORY);
  try {
    st.setItem(HISTORY_KEY, JSON.stringify(next));
    notify();
  } catch {
    // переполнение localStorage — молча пропускаем
  }
}

export function clearHistory(): void {
  const st = safeStorage();
  if (!st) return;
  st.removeItem(HISTORY_KEY);
  notify();
}
