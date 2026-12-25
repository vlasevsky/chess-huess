import type { Page } from '@playwright/test';

/**
 * Сервер по контракту (docs/contract.md) прямо в браузере: экраны онлайна, друзей и аккаунта без бэкенда.
 * Нужен проверкам вёрстки: они гоняют много экранов и размеров, живая партия им ни к чему.
 */
export const GAME_ID = '00000000-0000-4000-8000-000000000049';
export const FRIEND_ID = '00000000-0000-4000-8000-0000000000b2';
const ME = '00000000-0000-4000-8000-0000000000a1';
const NOW = '2026-01-01T00:00:00Z';
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
/** Позиция после `MOVES`. */
const FEN = 'r1b1kbnr/ppp1pppp/2n5/8/8/2N5/PPPP1PBP/R1BQK1NR w KQkq - 1 5';
const TC = { initialSec: 600, incrementSec: 0 };

/** Длинные ники: на коротких вёрстка не ломается. */
const player = (id: string, displayName: string, avatar = 1) => ({
  id, username: `user_${id.slice(-2)}`, displayName, avatar, rating: 1248, ratingProvisional: true, isGuest: false,
});
const me = player(ME, 'Максимилиан Грозн');
const rival = player(FRIEND_ID, 'Александра Велик', 2);
const profile = { ...me, avatarUrl: null, createdAt: NOW, email: 'maximilian.grozny@example.com', hasPassword: true, hasGoogle: false };

/** 1. e4 d5 2. exd5 Qxd5 3. Nc3 Qxg2 4. Bxg2: взятые фигуры у обоих; 4… Nc6, ход белых. */
export const MOVES = [
  ['e2e4', 'e4'], ['d7d5', 'd5'], ['e4d5', 'exd5'], ['d8d5', 'Qxd5'], ['b1c3', 'Nc3'], ['d5g2', 'Qxg2'], ['f1g2', 'Bxg2'], ['b8c6', 'Nc6'],
] as const;

/** `invite` — друг открыл ссылку: партия ему ещё не видна, есть только превью приглашения. */
export type GameKind = 'waiting' | 'active' | 'offer' | 'finished' | 'invite';
export type TimeControl = { initialSec: number; incrementSec: number } | null;

export function game(kind: GameKind, timeControl: TimeControl = TC) {
  const waiting = kind === 'waiting';
  const finished = kind === 'finished';
  return {
    id: GAME_ID, mode: 'online', status: waiting ? 'waiting' : finished ? 'finished' : 'active',
    whiteId: ME, blackId: waiting ? null : FRIEND_ID, white: me, black: waiting ? null : rival,
    aiLevel: null, timeControl, initialFen: START_FEN, currentFen: waiting ? START_FEN : FEN, pgn: '1. e4 d5 2. exd5 Qxd5 3. Nc3 Qxg2 4. Bxg2 Nc6',
    result: finished ? '1-0' : '*', endReason: finished ? 'resign' : null, inviteCode: waiting ? 'AbCd1234' : null,
    drawOfferBy: kind === 'offer' ? 'b' : null, rematchOfferBy: null, rematchDeclined: false, rematchGameId: null,
    clock: waiting ? null : { w: 545_000, b: 28_000 }, clockRunningSince: null,
    createdAt: NOW, updatedAt: NOW, finishedAt: finished ? NOW : null,
  };
}

const friends = {
  friends: [{ player: rival, online: true, since: NOW }, { player: player('c3', 'Кот'), online: false, since: NOW }],
  incoming: [{ player: player('d4', 'Владислав Быстрый', 3), createdAt: NOW }],
  outgoing: [{ player: player('e5', 'Анна'), createdAt: NOW }],
  blocked: [],
  challenges: [],
};
const stats = { online: { wins: 128, draws: 14, losses: 96 }, vsAi: { wins: 31, draws: 2, losses: 40 } };

export async function mockApi(page: Page, {
  kind = 'active',
  account = true,
  rated = true,
  timeControl = TC,
  inviteStatus = 'waiting',
  closeReason = null,
}: { kind?: GameKind; account?: boolean; rated?: boolean; timeControl?: TimeControl; inviteStatus?: 'waiting' | 'active' | 'aborted'; closeReason?: 'cancelled' | 'expired' | null } = {}) {
  const mine = { ...profile, isGuest: !account };
  const tokens = { accessToken: `x.${btoa(JSON.stringify({ exp: 4102444800 }))}.x`, refreshToken: 'refresh', profile: mine };
  if (account) await page.addInitScript((t) => localStorage.setItem('chess.auth', t), JSON.stringify(tokens));
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^.*\/api\/v1/, '');
    const answers: Record<string, unknown> = {
      'GET /config': { rated, searchWindow: { start: 100, step: 25, everyMs: 5_000, max: 300 } },
      'POST /auth/guest': tokens,
      'GET /me': mine,
      'PATCH /me': mine,
      'GET /me/privacy': { history: 'all', friendRequests: 'all' },
      'GET /me/search': { search: null, gameId: null },
      'POST /me/search': { search: { timeControl: TC, startedAt: new Date().toISOString() }, gameId: null },
      'GET /me/friends': friends,
      'GET /me/stats': stats,
      'GET /me/games': { items: [game('finished'), { ...game('finished'), id: GAME_ID.replace('49', '50'), result: '0-1' }], nextCursor: null },
      'GET /players': { items: [{ player: rival, relation: 'friend' }, { player: player('f6', 'Александр Второй'), relation: 'none' }] },
      [`GET /players/${FRIEND_ID}`]: { player: rival, relation: 'friend', requestsOpen: true, stats },
      [`GET /players/${FRIEND_ID}/games`]: { items: [game('finished')], nextCursor: null },
      [`GET /games/${GAME_ID}`]: kind !== 'invite' && {
        game: game(kind, timeControl),
        moves: kind === 'waiting' ? [] : MOVES.map(([uci, san], i) => ({ gameId: GAME_ID, ply: i + 1, san, uci, fenAfter: START_FEN, clockMs: 500_000, createdAt: NOW })),
      },
      [`GET /games/${GAME_ID}/invite`]: { gameId: GAME_ID, status: inviteStatus, creator: rival, creatorColor: 'b', timeControl, closeReason },
    };
    const json = answers[`${route.request().method()} ${path}`];
    if (json) return route.fulfill({ json });
    return route.fulfill({ status: 404, json: { error: { code: 'not_found', message: 'нет в моке e2e' } } });
  });
  // STOMP-сокет глушим: соединение висит в «connecting».
  await page.routeWebSocket(/\/ws$/, () => {});
}
