import type { GameResult } from '@chess/contract';

export const LAST_GAME_KEY = 'chess.lastGame';

export interface LastGameSummary {
  v: 1;
  mode: 'ai' | 'local';
  href: '/ai' | '/local';
  title: string;
  result: GameResult;
  resultLabel: string;
  movesMeta: string;
  finishedAt: number;
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function saveLastGame(summary: Omit<LastGameSummary, 'v' | 'finishedAt'>): void {
  const st = safeStorage();
  if (!st) return;
  try {
    const payload: LastGameSummary = { ...summary, v: 1, finishedAt: Date.now() };
    st.setItem(LAST_GAME_KEY, JSON.stringify(payload));
  } catch {
    // приватный режим / квота
  }
}

export function readLastGame(): LastGameSummary | null {
  const st = safeStorage();
  if (!st) return null;
  try {
    const raw = st.getItem(LAST_GAME_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LastGameSummary>;
    if (parsed.v !== 1 || (parsed.mode !== 'ai' && parsed.mode !== 'local') || !parsed.title || !parsed.resultLabel) {
      return null;
    }
    return parsed as LastGameSummary;
  } catch {
    return null;
  }
}

let cachedRaw: string | null = null;
let cachedLast: LastGameSummary | null = null;

/** Стабильный клиентский снимок для useSyncExternalStore (CHE-90). */
export function getLastGameSnapshot(): LastGameSummary | null {
  const st = safeStorage();
  if (!st) return null;
  const raw = st.getItem(LAST_GAME_KEY);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedLast = readLastGame();
  }
  return cachedLast;
}

export function getServerLastGameSnapshot(): LastGameSummary | null {
  return null;
}

export function subscribeLastGame(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('storage', onChange);
  return () => window.removeEventListener('storage', onChange);
}
