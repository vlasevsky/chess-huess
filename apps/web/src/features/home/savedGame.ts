import { createGame } from '@chess/chess-core';
import { AI_LEVEL_NAMES, AI_LEVELS, type AiLevel, type Color } from '@chess/contract';
import { AI_GAME_KEY } from '@/features/ai/aiStore';
import { movesMeta } from '@/components/game/Match';

export interface SavedGameSummary {
  mode: 'ai';
  href: '/ai';
  title: string;
  detail: string;
  me: Color;
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Проверяет, что сохранённые ходы легальны и партия ещё не закончена (CHE-278). */
function isValidUnfinishedMoves(moves: unknown[]): moves is string[] {
  if (moves.length === 0) return false;
  const g = createGame();
  for (const uci of moves) {
    if (typeof uci !== 'string' || !g.move(uci)) return false;
  }
  return !g.status().over;
}

/** Читает незаконченные партии из localStorage для карточки «Продолжить партию» на главной (CHE-111, CHE-278). */
export function readSavedGames(): SavedGameSummary[] {
  const st = safeStorage();
  if (!st) return [];
  const out: SavedGameSummary[] = [];

  try {
    const rawAi = st.getItem(AI_GAME_KEY);
    if (rawAi) {
      const s = JSON.parse(rawAi) as { v?: unknown; level?: unknown; me?: unknown; moves?: unknown };
      if (s.v === 1 && AI_LEVELS.includes(s.level as AiLevel) && Array.isArray(s.moves) && isValidUnfinishedMoves(s.moves)) {
        out.push({
          mode: 'ai',
          href: '/ai',
          title: `Против ИИ · ${AI_LEVEL_NAMES[s.level as AiLevel]}`,
          detail: movesMeta(s.moves.length),
          me: s.me === 'b' ? 'b' : 'w',
        });
      }
    }
  } catch {
    // битое сохранение игнорируем — оно очистится при открытии /ai
  }

  return out;
}

const EMPTY_SAVED: readonly SavedGameSummary[] = [];
let cachedKey = '';
let cachedList: readonly SavedGameSummary[] = EMPTY_SAVED;

/** Стабильный клиентский снимок для useSyncExternalStore (без setState в useEffect). */
export function getSavedGamesSnapshot(): readonly SavedGameSummary[] {
  const st = safeStorage();
  if (!st) return EMPTY_SAVED;
  const key = st.getItem(AI_GAME_KEY) ?? '';
  if (key !== cachedKey) {
    cachedKey = key;
    const list = readSavedGames();
    cachedList = list.length ? list : EMPTY_SAVED;
  }
  return cachedList;
}

export function getServerSavedGamesSnapshot(): readonly SavedGameSummary[] {
  return EMPTY_SAVED;
}

const listeners = new Set<() => void>();

/** Сбросить незаконченную партию (крестик на карточке «Продолжить партию»). */
export function clearSavedGames(): void {
  const st = safeStorage();
  if (!st) return;
  st.removeItem(AI_GAME_KEY);
  cachedKey = '';
  cachedList = EMPTY_SAVED;
  for (const fn of listeners) fn();
}

export function subscribeSavedGames(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange);
  if (typeof window === 'undefined') return () => void listeners.delete(onStoreChange);
  window.addEventListener('storage', onStoreChange);
  return () => {
    listeners.delete(onStoreChange);
    window.removeEventListener('storage', onStoreChange);
  };
}
