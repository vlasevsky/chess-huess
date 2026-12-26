import { createGame, openingTimeline, START_FEN } from '@chess/chess-core';
import type { AiLevel, Color, EndReason, FEN, Game, GameResult, TimeControl, UCI, UUID } from '@chess/contract';
import { getSession } from '@/features/online/api';

export const HISTORY_KEY = 'chess.history.v1';
const MAX_HISTORY = 50;

export interface HistoryPlayer {
  name: string;
  avatar: number | { aiLevel: AiLevel };
}

/**
 * Партия, записанная в браузере. У гостя это и есть история, у аккаунта — очередь партий с ИИ,
 * которые ещё не дошли до сервера (`transfer.ts`).
 */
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
  /** Партия с сервера: ходы ещё в тексте PGN. В браузер не записывается. */
  pgn?: string;
  /** Партия с ИИ: время каждого хода из `ucis`, мс, и число отмен. Нет — неизвестно (записи до CHE-225). */
  moveTimesMs?: number[];
  takebacks?: number;
  initialFen: FEN;
  meta: string;
  opening?: string;
  /** Рейтинг до и после: только у серверной партии на рейтинг. */
  ratingChange?: Game['ratingChange'];
  /** Нет у записей, сделанных до аккаунтов: там контроль виден только в `meta`. */
  timeControl?: TimeControl | null;
  /** Аккаунт, которому партия принадлежит. Нет — партия гостя. */
  owner?: UUID;
  /** `id` партии на сервере, если свой не подошёл (не UUID). */
  serverId?: UUID;
  /** Уже на сервере: запись дожидается, пока её сменит серверная. */
  sent?: true;
  /** Сервер партию не принял: она остаётся только здесь. */
  rejected?: true;
  /** Онлайн-партия, которой нет в этом аккаунте: принадлежит прежнему гостю. */
  foreignTo?: UUID;
}

/** Под каким id партия из браузера живёт на сервере. */
export const ownServerId = (e: HistoryEntry): string => e.serverId ?? e.id.replace(/^ai-/, '');

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

const listeners = new Set<() => void>();
const EMPTY: readonly HistoryEntry[] = [];
let cacheRaw: string | null = null;
let cacheList: readonly HistoryEntry[] = EMPTY;

function notify() {
  cacheRaw = null;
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

/** Меняет записи разом. `false` — хранилище недоступно или переполнено, ничего не изменилось. */
export function updateHistory(change: (list: HistoryEntry[]) => HistoryEntry[]): boolean {
  const st = safeStorage();
  if (!st) return false;
  try {
    const next = change(readHistory());
    if (next.length > 0) st.setItem(HISTORY_KEY, JSON.stringify(next));
    else st.removeItem(HISTORY_KEY);
  } catch {
    return false;
  }
  notify();
  return true;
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
export function detectOpeningLabel(ucis: readonly UCI[], initialFen: FEN): string | undefined {
  if (initialFen !== START_FEN || ucis.length === 0) return undefined;
  const g = createGame(initialFen);
  const fens: FEN[] = [];
  for (const u of ucis.slice(0, OPENING_PLIES)) {
    if (!g.move(u)) break;
    fens.push(g.fen());
  }
  const { chain } = openingTimeline(fens);
  if (chain.length === 0) return undefined;
  const last = chain[chain.length - 1]!;
  return `${last.eco} ${last.name}`;
}
/** Сколько первых полуходов хватает, чтобы назвать дебют. */
export const OPENING_PLIES = 20;

/**
 * Записывает законченную партию (дедупликация по id): с ИИ — от одного полухода, онлайн у гостя — от трёх.
 * Онлайн-партии аккаунта здесь не нужны: они уже на сервере.
 */
export function recordHistoryGame(entry: Omit<HistoryEntry, 'playedAt' | 'opening' | 'owner'>): void {
  if (entry.ucis.length < (entry.mode === 'ai' ? 1 : 3)) return;
  const session = getSession();
  const owner = session.status === 'account' ? session.profile.id : undefined;
  if (owner && entry.mode === 'online') return;
  if (readHistory().some((x) => x.id === entry.id)) return;
  const opening = detectOpeningLabel(entry.ucis, entry.initialFen);
  const full: HistoryEntry = {
    ...entry,
    playedAt: new Date().toISOString(),
    ...(opening ? { opening } : {}),
    ...(owner ? { owner } : {}),
  };
  // Лимит — только для истории гостя: партии, которые ждут отправки, не вытесняются.
  updateHistory((list) => {
    let guest = 0;
    return [full, ...list].filter((e) => e.owner !== undefined || ++guest <= MAX_HISTORY);
  });
}

/** Что сотрёт очистка: у гостя — его партии, у аккаунта — только те, что сервер не принял. */
export const isClearable = (e: HistoryEntry, account: UUID | null): boolean =>
  account ? e.owner === account && !!e.rejected : e.owner === undefined;

/** Очищает историю в браузере. Партии аккаунтов, ждущие отправки, остаются; на сервере ничего не меняется. */
export function clearHistory(account: UUID | null = null): void {
  updateHistory((list) => list.filter((e) => !isClearable(e, account)));
}

/** Аккаунт удалён: его партии, ждавшие отправки, больше никому не нужны. */
export function dropHistoryOf(owner: UUID): void {
  updateHistory((list) => list.filter((e) => e.owner !== owner));
}
