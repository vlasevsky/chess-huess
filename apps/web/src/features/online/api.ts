import {
  SERVER_NOW_HEADER,
  type ApiError,
  type AuthTokens,
  type Color,
  type DrawAction,
  type Game,
  type GameWithMoves,
  type InvitePreview,
  type MakeMoveResponse,
  type RematchAction,
  type TakebackAction,
  type TimeControl,
  type Profile,
  type UpdateProfileRequest,
} from '@chess/contract';
import { noteServerNow } from './clock';

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080/api/v1').replace(/\/$/, '');
const STORAGE_KEY = 'chess.auth';

/** STOMP-эндпоинт выводится из адреса REST: https://host/api/v1 → wss://host/ws. */
export function wsUrl(apiUrl = API_URL): string {
  return apiUrl.replace(/\/api\/v1$/, '').replace(/^http/, 'ws') + '/ws';
}

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function load(): AuthTokens | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AuthTokens) : null;
  } catch {
    return null;
  }
}

function save(tokens: AuthTokens | null) {
  if (tokens) localStorage.setItem(STORAGE_KEY, JSON.stringify(tokens));
  else localStorage.removeItem(STORAGE_KEY);
}

let auth: AuthTokens | null = null;
let pending: Promise<AuthTokens> | null = null;

async function raw<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(API_URL + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  // Сдвиг часов от сервера — по каждому ответу, и успешному, и с ошибкой (контракт §3).
  noteServerNow(res.headers?.get(SERVER_NOW_HEADER));
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const err = (data as ApiError | null)?.error;
    throw new ApiRequestError(res.status, err?.code ?? 'network', err?.message ?? res.statusText);
  }
  return data as T;
}

/** Срок access-токена (сек, epoch) из payload JWT. */
export function tokenExpiry(token: string): number {
  try {
    const payload = JSON.parse(atob(token.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof payload.exp === 'number' ? payload.exp : 0;
  } catch {
    return 0;
  }
}

/** Вход гостем при первом визите; токены живут в localStorage. */
export function ensureAuth(): Promise<AuthTokens> {
  auth ??= load();
  if (auth) return Promise.resolve(auth);
  pending ??= raw<AuthTokens>('POST', '/auth/guest').then((t) => {
    auth = t;
    save(t);
    pending = null;
    return t;
  });
  return pending;
}

async function refresh(): Promise<AuthTokens> {
  const current = await ensureAuth();
  pending ??= raw<AuthTokens>('POST', '/auth/refresh', { refreshToken: current.refreshToken })
    .catch(() => {
      // Refresh сгорел: начинаем заново гостем.
      auth = null;
      save(null);
      pending = null;
      return ensureAuth();
    })
    .then((t) => {
      auth = t;
      save(t);
      pending = null;
      return t;
    });
  return pending;
}

/** Access-токен, живой ещё минимум минуту (для STOMP CONNECT). */
export async function freshAccessToken(): Promise<string> {
  const t = await ensureAuth();
  if (tokenExpiry(t.accessToken) - Date.now() / 1000 > 60) return t.accessToken;
  return (await refresh()).accessToken;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const t = await ensureAuth();
  try {
    return await raw<T>(method, path, body, t.accessToken);
  } catch (e) {
    if (e instanceof ApiRequestError && e.status === 401) {
      const next = await refresh();
      return raw<T>(method, path, body, next.accessToken);
    }
    throw e;
  }
}

/** Токены, если гость уже вошёл; нового гостя не создаёт. */
export function currentAuth(): AuthTokens | null {
  auth ??= load();
  return auth;
}

/** Запоминает свежий профиль рядом с токенами (после `PATCH /me`). */
function rememberProfile(profile: Profile) {
  if (!auth) return;
  auth = { ...auth, profile };
  save(auth);
}

export const api = {
  me: () => ensureAuth().then((t) => t.profile),
  updateMe: (req: UpdateProfileRequest) =>
    request<Profile>('PATCH', '/me', req).then((p) => {
      rememberProfile(p);
      return p;
    }),
  createOnline: (color: Color | 'random', timeControl: TimeControl | null) =>
    request<Game>('POST', '/games', { mode: 'online', color, timeControl }),
  getGame: (id: string) => request<GameWithMoves>('GET', `/games/${id}`),
  invite: (id: string, code: string) =>
    request<InvitePreview>('GET', `/games/${id}/invite?code=${encodeURIComponent(code)}`),
  join: (id: string, inviteCode: string) => request<Game>('POST', `/games/${id}/join`, { inviteCode }),
  abort: (id: string) => request<Game>('POST', `/games/${id}/abort`),
  move: (id: string, uci: string, ply: number) =>
    request<MakeMoveResponse>('POST', `/games/${id}/moves`, { uci, ply }),
  resign: (id: string) => request<Game>('POST', `/games/${id}/resign`),
  draw: (id: string, action: DrawAction) => request<Game>('POST', `/games/${id}/draw`, { action }),
  takeback: (id: string, action: TakebackAction) => request<GameWithMoves>('POST', `/games/${id}/takeback`, { action }),
  rematch: (id: string, action: RematchAction) => request<Game>('POST', `/games/${id}/rematch`, { action }),
};

/** Только для тестов. */
export function __resetAuth() {
  auth = null;
  pending = null;
}
