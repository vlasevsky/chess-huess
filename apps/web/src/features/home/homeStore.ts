import { AI_LEVELS, RATED_TIME_CONTROLS, timeControlLabel, type AiLevel, type UUID } from '@chess/contract';
import { create } from 'zustand';
import { persist, type PersistStorage } from 'zustand/middleware';
import { DEFAULT_LEVEL } from '@/features/ai/aiStore';
import { DEFAULT_PRESET, NO_LIMIT, presetById, type PresetId } from '@/features/game/clock';
import { accountId, subscribeSession } from '@/features/online/api';
import type { ColorChoice } from './pickers';

export type HomeMode = 'rated' | 'ai' | 'friend';

export interface HomeChoice {
  mode: HomeMode;
  level: AiLevel;
  aiColor: ColorChoice;
  /** Время против ИИ: его выбирают на `/ai`, на главной такой настройки нет. */
  aiPreset: PresetId;
  friendColor: ColorChoice;
  friendPreset: PresetId;
  ratedPreset: PresetId;
}

/**
 * localStorage: последний выбор настроек партии, у каждого режима свой (docs/design/home.md, «Память настроек»).
 * Запись гостя — под этим ключом, аккаунта — `chess.home.<id>`: один игрок не видит выбор другого.
 */
export const HOME_KEY = 'chess.home';

export const DEFAULT_HOME: HomeChoice = {
  mode: 'ai',
  level: DEFAULT_LEVEL,
  aiColor: 'w',
  aiPreset: NO_LIMIT,
  friendColor: 'random',
  friendPreset: DEFAULT_PRESET,
  ratedPreset: DEFAULT_PRESET,
};

const isColor = (v: unknown) => v === 'w' || v === 'b' || v === 'random';
const isPreset = (v: unknown) => typeof v === 'string' && presetById(v) !== undefined;

/** Что ещё можно выбрать. Значение, которого больше нет, заменяем обычным, остальной выбор не трогаем. */
const ALLOWED: { [K in keyof HomeChoice]: (v: unknown) => boolean } = {
  mode: (v) => v === 'rated' || v === 'ai' || v === 'friend',
  level: (v) => AI_LEVELS.includes(v as AiLevel),
  aiColor: isColor,
  aiPreset: isPreset,
  friendColor: isColor,
  friendPreset: isPreset,
  ratedPreset: (v) => RATED_TIME_CONTROLS.some((tc) => timeControlLabel(tc) === v),
};
const FIELDS = Object.keys(ALLOWED) as (keyof HomeChoice)[];

/** Выбор из `source`, где недостающее и недопустимое — по умолчанию. */
function allowed(source: unknown): HomeChoice {
  const from = (typeof source === 'object' && source !== null ? source : {}) as Record<string, unknown>;
  return Object.fromEntries(FIELDS.map((k) => [k, ALLOWED[k](from[k]) ? from[k] : DEFAULT_HOME[k]])) as unknown as HomeChoice;
}

interface Saved {
  state: HomeChoice;
  version?: number;
}

/** Записи, которые `localStorage` не принял (закрыт или переполнен): до перезагрузки выбор живёт здесь. */
const memory = new Map<string, Saved>();

function read(key: string): Saved | null {
  const kept = memory.get(key);
  if (kept) return kept;
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    return typeof saved === 'object' && saved !== null && 'state' in saved ? (saved as Saved) : null;
  } catch {
    return null; // закрытое хранилище или битая запись
  }
}

function write(key: string, saved: Saved) {
  try {
    localStorage.setItem(key, JSON.stringify(saved));
    memory.delete(key);
  } catch {
    memory.set(key, saved);
  }
}

function drop(key: string) {
  memory.delete(key);
  try {
    localStorage.removeItem(key);
  } catch {
    // хранилище закрыто: стирать нечего
  }
}

const accountKey = (id: UUID) => `${HOME_KEY}.${id}`;

function currentKey(): string {
  try {
    const id = accountId();
    return id ? accountKey(id) : HOME_KEY;
  } catch {
    return HOME_KEY;
  }
}

/**
 * Гость вошёл в аккаунт. У аккаунта ещё нет своей записи — выбор гостя переходит к нему, как ник при регистрации.
 * Есть — действует она, но начатый гостем путь «Рейтинговая игра → войти» не теряется (CHE-244).
 */
function adoptGuest(key: string) {
  const guest = read(HOME_KEY);
  if (!guest) return;
  const own = read(key);
  if (!own) write(key, guest);
  else if (allowed(guest.state).mode === 'rated') write(key, { ...own, state: { ...allowed(own.state), mode: 'rated' } });
  drop(HOME_KEY);
}

/** Чья запись сейчас в сторе; `null` — ещё не читали. */
let loaded: string | null = null;

const storage: PersistStorage<HomeChoice> = {
  getItem: () => {
    loaded = currentKey();
    if (loaded !== HOME_KEY) adoptGuest(loaded);
    return read(loaded);
  },
  setItem: (_, saved) => write(currentKey(), saved),
  removeItem: () => drop(currentKey()),
};

interface HomeState extends HomeChoice {
  set: (patch: Partial<HomeChoice>) => void;
}

export const useHome = create<HomeState>()(
  persist((set) => ({ ...DEFAULT_HOME, set: (patch) => set(patch) }), {
    name: HOME_KEY,
    version: 2,
    // До второй версии был режим «вдвоём на одном экране» (CHE-222): `allowed` заменит его обычным.
    migrate: (old) => old as HomeChoice,
    storage,
    // Записи нет — выбор по умолчанию, а не прежнего игрока.
    merge: (saved, current) => ({ ...current, ...allowed(saved) }),
    // Читаем после гидрации (useEffect на экранах), чтобы серверная разметка совпала с первой клиентской.
    skipHydration: true,
    partialize: (s) => allowed(s),
  }),
);

// Вход, выход и смена аккаунта, в том числе в соседней вкладке: показываем выбор того, кто играет теперь.
if (typeof window !== 'undefined') {
  subscribeSession(() => {
    if (loaded !== null && loaded !== currentKey()) void useHome.persist.rehydrate();
  });
}

/** Выход: на устройстве начинает новый гость, прежний выбор ему не достаётся. */
export const dropGuestHome = () => drop(HOME_KEY);

/** Аккаунт удалён: его выбор больше никому не нужен. */
export const dropHomeOf = (id: UUID) => drop(accountKey(id));
