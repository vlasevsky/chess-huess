import { AI_LEVEL_NAMES, AI_LEVELS, type AiLevel } from '@chess/contract';
import { AI_GAME_KEY } from '@/features/ai/aiStore';
import { LOCAL_GAME_KEY } from '@/features/local/localStore';
import { movesMeta } from '@/components/game/Match';

export interface SavedGameSummary {
  mode: 'ai' | 'local';
  href: '/ai' | '/local';
  title: string;
  detail: string;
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
      const s = JSON.parse(rawAi) as { v?: unknown; level?: unknown; moves?: unknown };
      if (s.v === 1 && AI_LEVELS.includes(s.level as AiLevel) && Array.isArray(s.moves) && s.moves.length > 0) {
        out.push({
          mode: 'ai',
          href: '/ai',
          title: `Против ИИ · ${AI_LEVEL_NAMES[s.level as AiLevel]}`,
          detail: movesMeta(s.moves.length),
        });
      }
    }
  } catch {
    // битое сохранение игнорируем — оно очистится при открытии /ai
  }

  try {
    const rawLocal = st.getItem(LOCAL_GAME_KEY);
    if (rawLocal) {
      const s = JSON.parse(rawLocal) as { v?: unknown; moves?: unknown };
      if (s.v === 1 && Array.isArray(s.moves) && s.moves.length > 0) {
        out.push({
          mode: 'local',
          href: '/local',
          title: 'На одном экране',
          detail: movesMeta(s.moves.length),
        });
      }
    }
  } catch {
    // битое сохранение игнорируем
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
  const key = `${st.getItem(AI_GAME_KEY) ?? ''}\n${st.getItem(LOCAL_GAME_KEY) ?? ''}`;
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

export function subscribeSavedGames(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('storage', onStoreChange);
  return () => window.removeEventListener('storage', onStoreChange);
}
