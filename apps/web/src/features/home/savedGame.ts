import { AI_LEVEL_NAMES, AI_LEVELS, type AiLevel, type Color } from '@chess/contract';
import { AI_GAME_KEY } from '@/features/ai/aiStore';
import { movesMeta } from '@/components/game/Match';

export interface SavedGameSummary {
  mode: 'ai';
  href: '/ai';
  title: string;
  detail: string;
  me: Color;
  moves: readonly (readonly [uci: string, san: string])[];
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Читает незаконченные партии из localStorage для карточки «Продолжить партию» на главной (CHE-111). */
export function readSavedGames(): SavedGameSummary[] {
  const st = safeStorage();
  if (!st) return [];
  const out: SavedGameSummary[] = [];

  try {
    const rawAi = st.getItem(AI_GAME_KEY);
    if (rawAi) {
      const s = JSON.parse(rawAi) as { v?: unknown; level?: unknown; me?: unknown; moves?: unknown };
      if (s.v === 1 && AI_LEVELS.includes(s.level as AiLevel) && Array.isArray(s.moves) && s.moves.length > 0) {
        const parsedMoves: (readonly [string, string])[] = [];
        for (const m of s.moves) {
          if (m && typeof m === 'object' && typeof (m as { uci?: unknown }).uci === 'string') {
            parsedMoves.push([(m as { uci: string }).uci, typeof (m as { san?: unknown }).san === 'string' ? (m as { san: string }).san : '']);
          }
        }
        out.push({
          mode: 'ai',
          href: '/ai',
          title: `Против ИИ · ${AI_LEVEL_NAMES[s.level as AiLevel]}`,
          detail: movesMeta(s.moves.length),
          me: s.me === 'b' ? 'b' : 'w',
          moves: parsedMoves,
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
