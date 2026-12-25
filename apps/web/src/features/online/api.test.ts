import { afterEach, describe, expect, it, vi } from 'vitest';
import { __resetAuth, api, authApi, errorCode, REQUEST_TIMEOUT_MS, tokenExpiry, wsUrl } from './api';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('api', () => {
  it('wsUrl выводится из адреса REST', () => {
    expect(wsUrl('https://x.up.railway.app/api/v1')).toBe('wss://x.up.railway.app/ws');
    expect(wsUrl('http://localhost:8080/api/v1')).toBe('ws://localhost:8080/ws');
  });

  it('зависший запрос обрывается сам и считается ошибкой сети (CHE-266)', async () => {
    const stop = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(stop.signal);
    vi.stubGlobal('fetch', (_: string, init: RequestInit) => new Promise((_ok, fail) => init.signal!.addEventListener('abort', () => fail(init.signal!.reason))));
    const code = api.config().catch(errorCode);
    expect(timeout).toHaveBeenCalledWith(REQUEST_TIMEOUT_MS);
    stop.abort(new DOMException('Долго', 'TimeoutError'));
    expect(await code).toBe('network');
  });

  it('tokenExpiry читает exp из JWT', () => {
    const payload = btoa(JSON.stringify({ sub: 'u', exp: 1234 })).replace(/=+$/, '');
    expect(tokenExpiry(`h.${payload}.s`)).toBe(1234);
    expect(tokenExpiry('garbage')).toBe(0);
  });

  it('ответа ждём не вечно, но вход и обновление токенов не обрываем (CHE-265)', async () => {
    localStorage.clear();
    __resetAuth();
    const profile = { id: 'me', isGuest: true };
    const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify({ accessToken: 'a', refreshToken: 'r', profile })));
    vi.stubGlobal('fetch', fetch);
    await api.join('g1', 'code');
    await authApi.login({ email: 'a@b.c', password: 'x' });
    expect(fetch.mock.calls.map(([url, init]) => [url.replace(/^.*v1/, ''), init.signal instanceof AbortSignal])).toEqual([
      ['/auth/guest', true],
      ['/games/g1/join', true],
      ['/auth/login', false],
    ]);
    __resetAuth();
    localStorage.clear();
  });
});
