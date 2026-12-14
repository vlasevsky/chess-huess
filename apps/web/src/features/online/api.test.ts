import { describe, expect, it } from 'vitest';
import { tokenExpiry, wsUrl } from './api';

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
});
