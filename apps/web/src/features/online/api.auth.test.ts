import type { AuthTokens, Profile } from '@chess/contract';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { __resetAuth, api, ApiRequestError, authApi, ensureAuth, freshAccessToken, getSession, subscribeSession } from './api';

const profile = (id: string, isGuest: boolean): Profile => ({
  id,
  username: `${isGuest ? 'guest' : 'player'}_${id}`,
  isGuest,
  email: isGuest ? null : `${id}@example.com`,
  hasPassword: !isGuest,
  hasGoogle: false,
  displayName: 'Игрок #101',
  avatar: 1,
  avatarUrl: null,
  rating: 1200,
  createdAt: '',
});
const jwt = (exp: number, n = 0) => `h.${btoa(JSON.stringify({ exp, n }))}.s`;
const LIVE = Math.floor(Date.now() / 1000) + 900;
const DEAD = 1000;
const tokens = (id: string, isGuest: boolean, exp = LIVE, n = 0): AuthTokens => ({
  accessToken: jwt(exp, n),
  refreshToken: `r-${id}-${n}`,
  profile: profile(id, isGuest),
});

const reply = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(status === 204 ? null : JSON.stringify(body), { status, headers });
const fail = (status: number, code: string, headers = {}) => reply(status, { error: { code, message: code } }, headers);

type Handler = (body: unknown, token: string | null) => Response | Promise<Response>;
let routes: Record<string, Handler>;
let calls: string[];
const stored = () => JSON.parse(localStorage.getItem('chess.auth') ?? 'null') as AuthTokens | null;
const startWith = (t: AuthTokens) => localStorage.setItem('chess.auth', JSON.stringify(t));

beforeEach(() => {
  localStorage.clear();
  __resetAuth();
  calls = [];
  routes = {};
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const key = `${init.method} ${new URL(url).pathname.replace('/api/v1', '')}`;
      calls.push(key);
      const token = (init.headers as Record<string, string>).Authorization?.slice(7) ?? null;
      const h = routes[key];
      if (!h) throw new TypeError('Failed to fetch');
      return h(init.body ? JSON.parse(init.body as string) : undefined, token);
    }),
  );
});

describe('обновление токенов (контракт §3)', () => {
  it('обрыв сети и 5xx не выкидывают из аккаунта', async () => {
    startWith(tokens('a', false, DEAD));
    await expect(freshAccessToken()).rejects.toThrow();
    expect(stored()?.profile.id).toBe('a');
    routes['POST /auth/refresh'] = () => new Response('<html>Bad gateway</html>', { status: 502 });
    await expect(freshAccessToken()).rejects.toMatchObject({ code: 'network' });
    expect(stored()?.profile.id).toBe('a');
    expect(getSession().status).toBe('account');
  });

  it('сгоревший токен гостя — новый гость', async () => {
    startWith(tokens('g', true, DEAD));
    routes['POST /auth/refresh'] = () => fail(401, 'invalid_token');
    routes['POST /auth/guest'] = () => reply(200, tokens('g2', true));
    await freshAccessToken();
    expect(stored()?.profile.id).toBe('g2');
  });

  it('сгоревший токен аккаунта — «войдите снова», гость сам не создаётся', async () => {
    startWith(tokens('a', false, DEAD));
    routes['POST /auth/refresh'] = () => fail(401, 'invalid_token');
    routes['POST /auth/guest'] = () => reply(200, tokens('g', true));
    await expect(freshAccessToken()).rejects.toMatchObject({ code: 'session_expired' });
    expect(getSession().status).toBe('expired');
    // И после перезагрузки страницы.
    __resetAuth();
    await expect(ensureAuth()).rejects.toMatchObject({ code: 'session_expired' });
    expect(calls).not.toContain('POST /auth/guest');

    authApi.logout();
    expect(getSession().status).toBe('none');
    await ensureAuth();
    expect(getSession().status).toBe('guest');
  });

  it('параллельные запросы обновляют токен один раз и повторяются', async () => {
    startWith(tokens('a', false, LIVE, 1));
    routes['POST /auth/refresh'] = () => reply(200, tokens('a', false, LIVE, 2));
    routes['GET /me'] = (_, t) => (t === jwt(LIVE, 2) ? reply(200, profile('a', false)) : fail(401, 'unauthorized'));
    await Promise.all([api.fetchMe(), api.fetchMe()]);
    expect(calls.filter((c) => c === 'POST /auth/refresh')).toHaveLength(1);
  });

  it('токен уже обновила соседняя вкладка — берём его', async () => {
    startWith(tokens('a', false, DEAD, 1));
    await ensureAuth();
    startWith(tokens('a', false, LIVE, 2));
    await expect(freshAccessToken()).resolves.toBe(jwt(LIVE, 2));
    expect(calls).toEqual([]);
  });

  it('в соседней вкладке вошёл другой игрок — запрос от его имени не уходит', async () => {
    startWith(tokens('a', false, LIVE, 1));
    await ensureAuth();
    startWith(tokens('b', false, LIVE, 1));
    routes['PATCH /me'] = () => fail(401, 'unauthorized');
    await expect(api.updateMe({ displayName: 'А' })).rejects.toMatchObject({ code: 'session_changed' });
    expect(calls).toEqual(['PATCH /me']);
    expect(getSession().profile?.id).toBe('b');
  });

  it('после неудачного создания гостя можно попробовать снова', async () => {
    await expect(ensureAuth()).rejects.toThrow();
    routes['POST /auth/guest'] = () => reply(200, tokens('g', true));
    await expect(ensureAuth()).resolves.toMatchObject({ profile: { id: 'g' } });
  });
});

describe('вход и выход', () => {
  it('регистрация шлёт токен гостя, вход — нет', async () => {
    const guest = tokens('g', true);
    startWith(guest);
    const seen: (string | null)[] = [];
    routes['POST /auth/register'] = (_, t) => (seen.push(t), reply(200, tokens('g', false)));
    routes['POST /auth/login'] = (_, t) => (seen.push(t), reply(200, tokens('a', false)));
    await authApi.register({ email: 'e@e.ru', password: 'secret123', username: 'abc' });
    expect(getSession()).toMatchObject({ status: 'account', profile: { id: 'g' } });
    await authApi.login({ email: 'e@e.ru', password: 'secret123' });
    expect(seen).toEqual([guest.accessToken, null]);
    expect(stored()?.profile.id).toBe('a');
  });

  it('ошибка входа ничего не меняет и несёт Retry-After', async () => {
    startWith(tokens('g', true));
    routes['POST /auth/login'] = () => fail(429, 'too_many_requests', { 'Retry-After': '90' });
    const e = await authApi.login({ email: 'e@e.ru', password: 'x' }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiRequestError);
    expect(e).toMatchObject({ code: 'too_many_requests', retryAfter: 90 });
    expect(getSession().status).toBe('guest');
  });

  it('выход отзывает токен, без сети — всё равно выходит', async () => {
    startWith(tokens('a', false));
    let sent: unknown;
    routes['POST /auth/logout'] = (b) => ((sent = b), reply(204, null));
    authApi.logout();
    expect(stored()).toBeNull();
    await vi.waitFor(() => expect(sent).toEqual({ refreshToken: 'r-a-0' }));

    startWith(tokens('a', false));
    __resetAuth();
    delete routes['POST /auth/logout'];
    authApi.logout();
    expect(getSession().status).toBe('none');
  });

  it('вход в соседней вкладке виден здесь', () => {
    const seen = vi.fn();
    const stop = subscribeSession(seen);
    startWith(tokens('a', false));
    window.dispatchEvent(new StorageEvent('storage', { key: 'chess.auth' }));
    expect(seen).toHaveBeenCalled();
    expect(getSession().status).toBe('account');
    stop();
  });
});
