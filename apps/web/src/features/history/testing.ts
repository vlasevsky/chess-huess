import type { AuthTokens, Game, Profile, SaveGameRequest } from '@chess/contract';
import { vi } from 'vitest';
import { __resetAuth, currentAuth } from '@/features/online/api';
import { HISTORY_KEY, readHistory, type HistoryEntry } from './historyStore';
import { __resetTransfer } from './transfer';

/** Поддельный сервер истории: помнит сохранённые партии по игрокам. */

export const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const jwt = `h.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 9000 }))}.s`;
export function tokens(id: string, isGuest = false): AuthTokens {
  const profile: Profile = {
    id, username: `player_${id}`, isGuest, displayName: 'Вася', avatar: 1, avatarUrl: null, rating: 1200, createdAt: '',
    email: isGuest ? null : 'a@example.com', hasPassword: !isGuest, hasGoogle: false,
  };
  return { accessToken: `${jwt}.${id}`, refreshToken: `r-${id}`, profile };
}

/** Вход или выход в соседней вкладке: так сессия меняется без запроса. */
export function signIn(t: AuthTokens | null) {
  if (t) localStorage.setItem('chess.auth', JSON.stringify(t));
  else localStorage.removeItem('chess.auth');
  __resetAuth();
  window.dispatchEvent(new StorageEvent('storage', { key: 'chess.auth' }));
}

export const entry = (n: number, over: Partial<HistoryEntry> = {}): HistoryEntry => ({
  id: `ai-${uuid(n)}`,
  mode: 'ai',
  playedAt: `2026-12-${String(n).padStart(2, '0')}T10:00:00.000Z`,
  me: 'w',
  white: { name: 'Вася', avatar: 1 },
  black: { name: 'Хитрец', avatar: { aiLevel: 3 } },
  result: '0-1',
  endReason: 'resign',
  ucis: ['e2e4', 'e7e5', 'g1f3'],
  initialFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  meta: '2 хода · 3+2',
  ...over,
});
/** Партия, какой её отдаёт игровой экран: дату ставит запись. */
export const finished = (n: number): Omit<HistoryEntry, 'playedAt'> => {
  const e: Partial<HistoryEntry> = entry(n);
  delete e.playedAt;
  return e as Omit<HistoryEntry, 'playedAt'>;
};
export const seed = (...list: HistoryEntry[]) => localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
export const left = () => readHistory().filter((e) => !e.sent).map((e) => e.id);

export const game = (id: string, over: Partial<Game> = {}): Game => ({
  id, mode: 'online', status: 'finished', whiteId: 'a', blackId: 'z', white: null, black: null, aiLevel: null, timeControl: null,
  initialFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', currentFen: '', pgn: '1. e4 e5 2. Nf3', result: '1-0',
  endReason: 'resign', inviteCode: null, drawOfferBy: null, rematchOfferBy: null, rematchDeclined: false, rematchGameId: null,
  clock: null, clockRunningSince: null, createdAt: '', updatedAt: '', finishedAt: '2026-12-10T10:00:00Z', ...over,
});

export function fakeServer() {
  const server = {
    /** Кому и что сохранено, в порядке прихода. */
    saved: [] as { player: string; id: string; req: SaveGameRequest }[],
    /** Онлайн-партии игроков для `GET /games/{id}`. */
    online: {} as Record<string, string[]>,
    calls: [] as string[],
    /** Ответ вместо обычного: бросок — обрыв сети. */
    intercept: null as null | ((method: string, path: string, player: string) => Response | null),
    list: (() => ({ items: [], nextCursor: null })) as (q: URLSearchParams, player: string) => unknown,
    stats: { online: { wins: 0, draws: 0, losses: 0 }, vsAi: { wins: 0, draws: 0, losses: 0 } },
  };
  localStorage.clear();
  __resetAuth();
  __resetTransfer();
  vi.stubGlobal('fetch', vi.fn(async (input: string, init: RequestInit) => {
    const url = new URL(input);
    const path = url.pathname.replace('/api/v1', '');
    const player = currentAuth()?.profile.id ?? '';
    server.calls.push(`${init.method} ${path}`);
    const special = server.intercept?.(init.method!, path, player);
    if (special) return special;
    const id = path.replace('/games/', '');
    if (init.method === 'PUT') {
      if (!server.saved.some((s) => s.id === id)) server.saved.push({ player, id, req: JSON.parse(init.body as string) });
      return ok(game(id, { mode: 'vs_ai' }));
    }
    if (path === '/me/games') return ok(server.list(url.searchParams, player));
    if (path === '/me/stats') return ok(server.stats);
    if (path.startsWith('/games/') && server.online[player]?.includes(id)) return ok({ game: game(id), moves: [] });
    return fail(404, 'not_found');
  }));
  return server;
}
export const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
export const fail = (status: number, code: string, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify({ error: { code, message: code } }), { status, headers });
