import { countPlies, movesFromPgn } from '@chess/chess-core';
import { AI_LEVEL_NAMES, type Color, type Game, type PlayerInfo, type PlayerOutcome, type PlayerStats, type ScoreLine } from '@chess/contract';
import { movesMeta } from '@/components/game/Match';
import { timeControlText } from '@/features/online/clock';
import { detectOpeningLabel, OPENING_PLIES, ownServerId, type HistoryEntry, type HistoryPlayer } from './historyStore';

export interface HistoryFilter {
  mode: 'all' | 'online' | 'vs_ai';
  result: 'all' | PlayerOutcome;
}
export const NO_FILTER: HistoryFilter = { mode: 'all', result: 'all' };

export function outcomeOf(e: Pick<HistoryEntry, 'result' | 'me'>): PlayerOutcome {
  if (e.result === '1/2-1/2') return 'draw';
  return (e.result === '1-0') === (e.me === 'w') ? 'win' : 'loss';
}

const playedMs = (e: HistoryEntry) => Date.parse(e.playedAt) || 0;
/** Самая поздняя партия; у испорченной даты места впереди нет. */
export const latestOf = (list: readonly HistoryEntry[]): HistoryEntry | null =>
  list.reduce<HistoryEntry | null>((a, b) => (a && playedMs(a) >= playedMs(b) ? a : b), null);

export const matches = (e: HistoryEntry, f: HistoryFilter): boolean =>
  (f.mode === 'all' || f.mode === (e.mode === 'ai' ? 'vs_ai' : 'online')) &&
  (f.result === 'all' || f.result === outcomeOf(e));

/** Партия с сервера в том же виде, что и записанная в браузере. Ходы достаёт `withMoves`, когда откроют разбор. */
export function fromGame(g: Game, playerId: string): HistoryEntry {
  const me: Color = g.whiteId === playerId ? 'w' : 'b';
  const side = (p: PlayerInfo | null): HistoryPlayer => {
    if (p) return { name: p.displayName, avatar: p.avatar };
    const aiLevel = g.aiLevel ?? 1;
    return { name: AI_LEVEL_NAMES[aiLevel], avatar: { aiLevel } };
  };
  const opening = detectOpeningLabel(movesFromPgn(g.pgn, g.initialFen, OPENING_PLIES), g.initialFen);
  const control = timeControlText(g.timeControl);
  return {
    id: g.id,
    mode: g.mode === 'vs_ai' ? 'ai' : 'online',
    playedAt: g.finishedAt ?? g.updatedAt,
    me,
    white: side(g.white),
    black: side(g.black),
    result: g.result,
    endReason: g.endReason,
    ucis: [],
    pgn: g.pgn,
    initialFen: g.initialFen,
    meta: movesMeta(countPlies(g.pgn), control),
    ...(opening ? { opening } : {}),
    ...(g.ratingChange ? { ratingChange: g.ratingChange } : {}),
  };
}

export const withMoves = (e: HistoryEntry): HistoryEntry =>
  e.pgn === undefined || e.ucis.length > 0 ? e : { ...e, ucis: movesFromPgn(e.pgn, e.initialFen) };

/** Разбор есть со второго хода партии (как `canReview` в разборе). */
export const reviewable = (e: HistoryEntry): boolean => (e.pgn === undefined ? e.ucis.length : countPlies(e.pgn)) >= 3;

const EMPTY_LINE: ScoreLine = { wins: 0, draws: 0, losses: 0 };
export const EMPTY_STATS: PlayerStats = { online: EMPTY_LINE, vsAi: EMPTY_LINE };

/** Счёт вместе с партиями из браузера. */
export function addToStats(stats: PlayerStats, entries: readonly HistoryEntry[]): PlayerStats {
  const out = { online: { ...stats.online }, vsAi: { ...stats.vsAi } };
  for (const e of entries) {
    const line = e.mode === 'ai' ? out.vsAi : out.online;
    const o = outcomeOf(e);
    if (o === 'win') line.wins++;
    else if (o === 'draw') line.draws++;
    else line.losses++;
  }
  return out;
}

/**
 * Серверные партии и те, что ещё в браузере, одним списком по дате. Пока загружены не все страницы,
 * местная партия старше последней загруженной ждёт своей страницы.
 */
export function mergeEntries(server: readonly HistoryEntry[], local: readonly HistoryEntry[], hasMore: boolean): HistoryEntry[] {
  const oldest = hasMore ? Date.parse(server.at(-1)?.playedAt ?? '') : NaN;
  const known = new Set(server.map((e) => e.id));
  const extra = local.filter((e) => !known.has(ownServerId(e)) && (Number.isNaN(oldest) || Date.parse(e.playedAt) >= oldest));
  return [...extra, ...server].sort((a, b) => Date.parse(b.playedAt) - Date.parse(a.playedAt));
}
