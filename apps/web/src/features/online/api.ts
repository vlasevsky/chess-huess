import {
  SERVER_NOW_HEADER,
  type AccountSettings,
  type ApiError,
  type AppConfig,
  type AuthTokens,
  type Challenge,
  type ChallengeAction,
  type Color,
  type CreateChallengeRequest,
  type DrawAction,
  type FriendAction,
  type FriendsState,
  type Game,
  type GameWithMoves,
  type GoogleAuthResult,
  type GuestImport,
  type GuestImportRequest,
  type GuestImportResult,
  type GuestProgress,
  type InvitePreview,
  type ListGamesQuery,
  type LoginRequest,
  type MakeMoveResponse,
  type MoveCheck,
  type Page,
  type PlayerCard,
  type PlayerProgress,
  type PlayerStats,
  type PrivacySettings,
  type ProgressActionRequest,
  type ProgressActionResult,
  type PublicProfile,
  type RegisterRequest,
  type RematchAction,
  type ReviewShare,
  type SaveGameRequest,
  type SearchState,
  type SharedGameReview,
  type TakebackAction,
  type TimeControl,
  type UUID,
  type Profile,
  type UpdateProfileRequest,
} from '@chess/contract';
import { noteServerNow } from './clock';

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080/api/v1').replace(/\/$/, '');
/** Дольше ответа не ждём: зависший запрос — такая же ошибка сети, её видно и можно повторить (CHE-266). */
export const REQUEST_TIMEOUT_MS = 20_000;
const AUTH_KEY = 'chess.auth';
const EXPIRED_KEY = 'chess.auth.expired';
/** Прежние версии писали сюда единицу вместо id аккаунта. */
const UNKNOWN = '1';

/** STOMP-эндпоинт выводится из адреса REST: https://host/api/v1 → wss://host/ws. */
export function wsUrl(apiUrl = API_URL): string {
  return apiUrl.replace(/\/api\/v1$/, '').replace(/^http/, 'ws') + '/ws';
}

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    /** Через сколько секунд повторить (`too_many_requests`). */
    readonly retryAfter: number | null = null,
  ) {
    super(message);
  }
}

/** Код ошибки контракта; всё, что пришло не от API (обрыв, прокси), — `network`. */
export const errorCode = (e: unknown): string => (e instanceof ApiRequestError ? e.code : 'network');

/* ── Сессия ── */

export type Session =
  /** Ещё не играл онлайн: гость появится при первом запросе. */
  | { status: 'none'; profile: null }
  | { status: 'guest' | 'account'; profile: Profile }
  /** Сессия аккаунта сгорела: в гостя сами не превращаем (контракт §3), ждём входа или выхода. */
  | { status: 'expired'; profile: null };

const NONE: Session = { status: 'none', profile: null };
const EXPIRED: Session = { status: 'expired', profile: null };

function load(): AuthTokens | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(AUTH_KEY);
    return raw ? (JSON.parse(raw) as AuthTokens) : null;
  } catch {
    return null;
  }
}

const loadExpired = () => typeof localStorage !== 'undefined' && localStorage.getItem(EXPIRED_KEY) !== null;

let auth: AuthTokens | null = null;
let session: Session | null = null;
let creating: Promise<AuthTokens> | null = null;
let refreshing: Promise<AuthTokens> | null = null;
const listeners = new Set<() => void>();

function read(): Session {
  if (auth) return { status: auth.profile.isGuest ? 'guest' : 'account', profile: auth.profile };
  return loadExpired() ? EXPIRED : NONE;
}

function notify() {
  session = read();
  for (const l of listeners) l();
}

function setAuth(tokens: AuthTokens | null, { expired = false } = {}) {
  const before = auth?.profile.id;
  auth = tokens;
  if (tokens) localStorage.setItem(AUTH_KEY, JSON.stringify(tokens));
  else localStorage.removeItem(AUTH_KEY);
  if (expired) localStorage.setItem(EXPIRED_KEY, before ?? UNKNOWN);
  else localStorage.removeItem(EXPIRED_KEY);
  notify();
}

/** Текущая сессия; ссылка не меняется, пока не сменилась сама сессия (для `useSyncExternalStore`). */
export function getSession(): Session {
  if (!session) {
    auth ??= load();
    session = read();
  }
  return session;
}

/** Чьи записи в этом браузере: id аккаунта, в том числе с истёкшей сессией, или `null` — гость. */
export function accountId(): UUID | null {
  const s = getSession();
  if (s.status === 'account') return s.profile.id;
  if (s.status !== 'expired') return null;
  const id = localStorage.getItem(EXPIRED_KEY);
  return id && id !== UNKNOWN ? id : null;
}

/** Подписка на вход, выход и смену профиля — и в этой вкладке, и в соседних. */
export function subscribeSession(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener('storage', onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener('storage', onStorage);
  };
}

function onStorage(e: StorageEvent) {
  // key === null — хранилище очистили целиком.
  if (e.key !== null && e.key !== AUTH_KEY && e.key !== EXPIRED_KEY) return;
  auth = load();
  notify();
}

/** Токены, если игрок уже вошёл (в т. ч. гостем); нового гостя не создаёт. */
export function currentAuth(): AuthTokens | null {
  auth ??= load();
  return auth;
}

async function raw<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  // Одноразовый refresh-токен и вход не обрываем: сервер мог уже сменить токены, и сессия пропала бы.
  const patient = path.startsWith('/auth/') && path !== '/auth/guest';
  const res = await fetch(API_URL + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: patient ? undefined : AbortSignal.timeout?.(REQUEST_TIMEOUT_MS), // Safari до 16 такого не умеет: там ждём, сколько ждёт сам браузер
  });
  // Сдвиг часов от сервера — по каждому ответу, и успешному, и с ошибкой (контракт §3).
  noteServerNow(res.headers?.get(SERVER_NOW_HEADER));
  const text = await res.text();
  if (!res.ok) {
    let err: ApiError['error'] | undefined;
    try {
      err = (JSON.parse(text) as ApiError | null)?.error;
    } catch {
      // Ответ прокси, а не API.
    }
    const retryAfter = Number(res.headers?.get('Retry-After') ?? NaN);
    throw new ApiRequestError(
      res.status,
      err?.code ?? 'network',
      err?.message ?? res.statusText,
      Number.isFinite(retryAfter) ? retryAfter : null,
    );
  }
  return (text ? JSON.parse(text) : null) as T;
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

const sessionExpired = () => new ApiRequestError(401, 'session_expired', 'Сессия закончилась. Войдите в аккаунт снова.');

/** Вход гостем при первом визите; токены живут в localStorage. */
export function ensureAuth(): Promise<AuthTokens> {
  const current = currentAuth();
  if (current) return Promise.resolve(current);
  if (loadExpired()) return Promise.reject(sessionExpired());
  creating ??= raw<AuthTokens>('POST', '/auth/guest')
    .then((t) => {
      // Пока летел запрос, игрок мог войти в аккаунт: гость уже не нужен.
      if (auth) return auth;
      setAuth(t);
      return t;
    })
    .finally(() => {
      creating = null;
    });
  return creating;
}

/** Обновление токенов — по одному на все вкладки: refresh-токен одноразовый. */
function exclusive<T>(run: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  return locks ? (locks.request('chess.auth.refresh', run) as Promise<T>) : run();
}

/** Новая пара вместо `stale`. Чужую сессию (в соседней вкладке вошли в другой аккаунт) не подсовывает. */
function refresh(stale: AuthTokens): Promise<AuthTokens> {
  refreshing ??= exclusive(async () => {
    const stored = load();
    if (stored?.refreshToken !== stale.refreshToken) {
      auth = stored;
      notify();
      if (stored?.profile.id === stale.profile.id) return stored;
      throw new ApiRequestError(401, 'session_changed', 'Вы вошли под другим именем. Повторите действие.');
    }
    try {
      const next = await raw<AuthTokens>('POST', '/auth/refresh', { refreshToken: stale.refreshToken });
      // Пока летел ответ, игрок вышел или вошёл заново — его выбор важнее.
      if (load()?.refreshToken === stale.refreshToken) setAuth(next);
      return next;
    } catch (e) {
      // Обрыв сети и 5xx токены не трогают (контракт §3).
      if (errorCode(e) !== 'invalid_token') throw e;
      if (load()?.refreshToken !== stale.refreshToken) throw e;
      if (stale.profile.isGuest) {
        setAuth(null);
        return ensureAuth();
      }
      setAuth(null, { expired: true });
      throw sessionExpired();
    }
  }).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function fresh(): Promise<AuthTokens> {
  const t = await ensureAuth();
  return tokenExpiry(t.accessToken) - Date.now() / 1000 > 60 ? t : refresh(t);
}

/** Access-токен, живой ещё минимум минуту (для STOMP CONNECT). */
export const freshAccessToken = (): Promise<string> => fresh().then((t) => t.accessToken);

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const t = await ensureAuth();
  try {
    return await raw<T>(method, path, body, t.accessToken);
  } catch (e) {
    if (e instanceof ApiRequestError && e.status === 401 && e.code === 'unauthorized') {
      const next = await refresh(t);
      return raw<T>(method, path, body, next.accessToken);
    }
    throw e;
  }
}

/** Вход и регистрация. С токеном гостя сервер превращает его в аккаунт: тот же id, партии сохраняются. */
async function signIn<T extends AuthTokens>(path: string, body: unknown, { asGuest }: { asGuest: boolean }): Promise<T> {
  const guest = asGuest && currentAuth()?.profile.isGuest ? await fresh() : null;
  const tokens = await raw<T>('POST', path, body, guest?.accessToken).catch(async (e: unknown) => {
    // Часы устройства отстают: токен гостя уже просрочен, хотя здесь казался живым.
    if (!guest || errorCode(e) !== 'unauthorized') throw e;
    return raw<T>('POST', path, body, (await refresh(guest)).accessToken);
  });
  setAuth({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, profile: tokens.profile });
  return tokens;
}

export const authApi = {
  register: (req: RegisterRequest) => signIn<AuthTokens>('/auth/register', req, { asGuest: true }),
  login: (req: LoginRequest) => signIn<AuthTokens>('/auth/login', req, { asGuest: false }),
  google: (idToken: string) => signIn<GoogleAuthResult>('/auth/google', { idToken }, { asGuest: true }),
  /** Выход с этого устройства. Без сети токен на сервере доживёт свой срок, но здесь его уже нет. */
  logout: () => {
    const refreshToken = currentAuth()?.refreshToken;
    setAuth(null);
    if (refreshToken) void raw<null>('POST', '/auth/logout', { refreshToken }).catch(() => {});
  },
};

/** Запоминает свежий профиль рядом с токенами (после `GET` и `PATCH /me`). */
function rememberProfile(profile: Profile): Profile {
  if (auth?.profile.id === profile.id) setAuth({ ...auth, profile });
  return profile;
}

function toSearch(query: ListGamesQuery): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined) q.set(k, String(v));
  return q.size > 0 ? `?${q}` : '';
}

export const api = {
  /** Что включено на сервере; гостя ради этого не создаём. */
  config: () => raw<AppConfig>('GET', '/config'),
  /** Профиль из последнего ответа сервера, без запроса. */
  me: () => ensureAuth().then((t) => t.profile),
  fetchMe: () => request<Profile>('GET', '/me').then(rememberProfile),
  updateMe: (req: UpdateProfileRequest) => request<Profile>('PATCH', '/me', req).then(rememberProfile),
  privacy: () => request<PrivacySettings>('GET', '/me/privacy'),
  updatePrivacy: (req: Partial<PrivacySettings>) => request<PrivacySettings>('PATCH', '/me/privacy', req),
  progress: (timeZone?: string) =>
    request<PlayerProgress>('GET', `/me/progress${timeZone ? `?timeZone=${encodeURIComponent(timeZone)}` : ''}`),
  progressAction: (req: ProgressActionRequest) => request<ProgressActionResult>('POST', '/me/progress/actions', req),
  previewGuestImport: (guest: GuestProgress) => request<GuestImport>('POST', '/me/progress/import/preview', guest),
  importGuestProgress: (req: GuestImportRequest) => request<GuestImportResult>('POST', '/me/progress/import', req),
  moveChecks: (gameId: UUID) =>
    request<{ items: MoveCheck[] }>('GET', `/me/checks?gameId=${encodeURIComponent(gameId)}`).then((r) => r.items),
  accountSettings: () => request<{ settings: AccountSettings | null }>('GET', '/me/settings').then((r) => r.settings),
  updateAccountSettings: (patch: Partial<AccountSettings>) =>
    request<{ settings: AccountSettings }>('PATCH', '/me/settings', patch).then((r) => r.settings),
  deleteMe: () => request<null>('DELETE', '/me'),
  linkGoogle: (idToken: string) => request<Profile>('POST', '/me/google', { idToken }).then(rememberProfile),
  createOnline: (color: Color | 'random', timeControl: TimeControl | null) =>
    request<Game>('POST', '/games', { mode: 'online', color, timeControl }),
  /** Законченная партия с ИИ. Повтор с тем же `id` безопасен. */
  saveGame: (id: string, req: SaveGameRequest) => request<Game>('PUT', `/games/${id}`, req),
  listGames: (query: ListGamesQuery = {}) => request<Page<Game>>('GET', `/me/games${toSearch(query)}`),
  stats: () => request<PlayerStats>('GET', '/me/stats'),
  friends: () => request<FriendsState>('GET', '/me/friends'),
  friendAction: (playerId: string, action: FriendAction) =>
    request<FriendsState>('POST', `/me/friends/${playerId}`, { action }),
  searchPlayers: (q: string) =>
    request<{ items: PlayerCard[] }>('GET', `/players?q=${encodeURIComponent(q)}`).then((r) => r.items),
  player: (id: string) => request<PublicProfile>('GET', `/players/${id}`),
  playerGames: (id: string, query: ListGamesQuery = {}) =>
    request<Page<Game>>('GET', `/players/${id}/games${toSearch(query)}`),
  challenge: (req: CreateChallengeRequest) => request<Challenge>('POST', '/me/challenges', req),
  answerChallenge: (id: string, action: ChallengeAction) =>
    request<{ gameId: string | null }>('POST', `/me/challenges/${id}`, { action }),
  search: () => request<SearchState>('GET', '/me/search'),
  startSearch: (timeControl: TimeControl) => request<SearchState>('POST', '/me/search', { timeControl }),
  cancelSearch: () => request<SearchState>('DELETE', '/me/search'),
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
  /** Публичная ссылка на разбор партии (CHE-248): статус, включение и отзыв для участника. */
  getReviewShare: (id: string) => request<ReviewShare>('GET', `/games/${id}/share`),
  enableReviewShare: (id: string) => request<ReviewShare>('POST', `/games/${id}/share`),
  revokeReviewShare: (id: string) => request<ReviewShare>('DELETE', `/games/${id}/share`),
  /** Публичный разбор по токену без авторизации (гостя не создаёт, CHE-248). */
  getSharedReview: (token: string) => raw<SharedGameReview>('GET', `/review/${encodeURIComponent(token)}`),
};

/** Только для тестов. */
export function __resetAuth() {
  auth = null;
  session = null;
  creating = null;
  refreshing = null;
}
