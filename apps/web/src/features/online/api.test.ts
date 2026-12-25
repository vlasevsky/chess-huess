import { afterEach, describe, expect, it, vi } from 'vitest';
import { __resetAuth, api, authApi, tokenExpiry, wsUrl } from './api';

afterEach(() => vi.unstubAllGlobals());

describe('api', () => {
  it('wsUrl выводится из адреса REST', () => {
    expect(wsUrl('https://x.up.railway.app/api/v1')).toBe('wss://x.up.railway.app/ws');
    expect(wsUrl('http://localhost:8080/api/v1')).toBe('ws://localhost:8080/ws');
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
