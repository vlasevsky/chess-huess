/**
 * Общие типы проекта. Источник истины — docs/contract.md (v0.18), §1–4.
 * Любое изменение — отдельным PR с префиксом `contract:` (см. AGENTS.md).
 *
 * Перечисления заданы как `as const`-массивы: из них выводятся типы,
 * а сами массивы пригодны для рантайм-проверок (валидация ответов API, UI-списки).
 */
import type {
  AccountSettings,
  GuestImport,
  GuestImportRequest,
  GuestImportResult,
  GuestProgress,
  MoveCheck,
  PlayerProgress,
  ProgressActionRequest,
  ProgressActionResult,
} from './progress';

export const CONTRACT_VERSION = '0.18' as const;

/** Прогресс аккаунта, перенос прогресса гостя, настройки игры (§3). */
export * from './progress';

// ───────────────────────── §1. Базовые типы ─────────────────────────

export const COLORS = ['w', 'b'] as const;
export type Color = (typeof COLORS)[number];

/** Стандартная FEN-строка. */
export type FEN = string;
/** Короткая алгебраическая нотация: 'Nf3', 'exd5', 'O-O', 'e8=Q+'. */
export type SAN = string;
/** Ход в UCI: 'g1f3', 'e7e8q'. */
export type UCI = string;
export type UUID = string;
/** Дата в ISO 8601. */
export type ISODate = string;

export const GAME_MODES = ['vs_ai', 'local', 'online'] as const;
export type GameMode = (typeof GAME_MODES)[number];

export const GAME_STATUSES = ['waiting', 'active', 'finished', 'aborted'] as const;
export type GameStatus = (typeof GAME_STATUSES)[number];

export const GAME_RESULTS = ['1-0', '0-1', '1/2-1/2', '*'] as const;
export type GameResult = (typeof GAME_RESULTS)[number];

export const END_REASONS = [
  'checkmate',
  'resign',
  'timeout',
  'stalemate',
  'insufficient_material',
  'threefold',
  'fifty_moves',
  'agreement',
  /** В v1.0 не используется: оставлено на будущее. */
  'abandoned',
] as const;
export type EndReason = (typeof END_REASONS)[number];

/** Контроль времени. Отсутствие часов — `null` в полях, где он используется. */
export interface TimeControl {
  initialSec: number;
  incrementSec: number;
}

/** Пресеты онлайн-часов и Pass & Play. «Без лимита» — `timeControl: null`. Другие значения → `invalid_params`. */
export const TIME_CONTROL_PRESETS = [
  { initialSec: 60, incrementSec: 1 },
  { initialSec: 180, incrementSec: 2 },
  { initialSec: 300, incrementSec: 0 },
  { initialSec: 600, incrementSec: 0 },
] as const satisfies readonly TimeControl[];

/** Подпись пресета: `{ initialSec: 180, incrementSec: 2 }` → `'3+2'`. */
export const timeControlLabel = (tc: TimeControl): string => `${tc.initialSec / 60}+${tc.incrementSec}`;

/** Контроли рейтинговой игры: у каждого своя очередь поиска. */
export const RATED_TIME_CONTROLS = [
  { initialSec: 180, incrementSec: 2 },
  { initialSec: 300, incrementSec: 0 },
  { initialSec: 600, incrementSec: 0 },
] as const satisfies readonly TimeControl[];

export const AI_LEVELS = [1, 2, 3, 4, 5] as const;
export type AiLevel = (typeof AI_LEVELS)[number];
/** Имена уровней ИИ (UX/UI §3.1). Параметры движка — `AI_LEVEL_PARAMS` в `chess-core`. */
export const AI_LEVEL_NAMES: Readonly<Record<AiLevel, string>> = {
  1: 'Пупсик',
  2: 'Знайка',
  3: 'Хитрец',
  4: 'Профессор',
  5: 'Мегамозг',
};

/** Аватар — номер монстра в альбоме. */
export const AVATAR_IDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20] as const;
export type AvatarId = (typeof AVATAR_IDS)[number];
/** Целое число 1–20. Открыт ли монстр у игрока, не проверяет. */
export const isAvatarId = (v: unknown): v is AvatarId => (AVATAR_IDS as readonly unknown[]).includes(v);

export const PRESENCE_STATUSES = ['online', 'idle', 'offline'] as const;
export type PresenceStatus = (typeof PRESENCE_STATUSES)[number];

/** Эмоции в онлайн-партии (§4, «Эмоции»): рассылаются через WebSocket, в БД не хранятся. */
export const REACTION_IDS = ['gl', 'wow', 'oops'] as const;
export type ReactionId = (typeof REACTION_IDS)[number];
export const REACTION_LABELS: Readonly<Record<ReactionId, string>> = {
  gl: 'Удачи!',
  wow: 'Вау!',
  oops: 'Упс!',
};
/** Знакомый ли код: остальные клиент молча пропускает. */
export const isReactionId = (code: string): code is ReactionId => (REACTION_IDS as readonly string[]).includes(code);

// ───────────────────────── §2. Модели данных ─────────────────────────

export interface Profile {
  id: UUID;
  username: string;
  isGuest: boolean;
  /** Ник для UI: 1–16 символов после trim, не уникальный. По умолчанию «Игрок #NNN». */
  displayName: string;
  /** По умолчанию 1. */
  avatar: AvatarId;
  /** Задел под загруженные аватары, в v1.0 всегда null. */
  avatarUrl: string | null;
  /** Glicko-2, по умолчанию 1200. Меняют только рейтинговые партии. */
  rating: number;
  /** Калибровка: рейтинговых партий меньше `RATING_PROVISIONAL_GAMES`. В UI рейтинг только цифрами, в итоге партии строка «Первые 10 партий рейтинг уточняется». Нет поля = false. */
  ratingProvisional?: boolean;
  createdAt: ISODate;
  /** null у гостя. Видит только сам игрок: в `PlayerInfo` почты нет. */
  email: string | null;
  /** Можно войти по почте и паролю. */
  hasPassword: boolean;
  /** Привязан вход через Google. */
  hasGoogle: boolean;
}

/** Краткие данные игрока для плашек и приглашения. */
export interface PlayerInfo {
  id: UUID;
  /** Технический (`guest_…`), в UI не показывается. */
  username: string;
  displayName: string;
  avatar: AvatarId;
  rating: number;
  /** Калибровка: рейтинговых партий меньше `RATING_PROVISIONAL_GAMES`. В UI рейтинг только цифрами, в итоге партии строка «Первые 10 партий рейтинг уточняется». Нет поля = false. */
  ratingProvisional?: boolean;
  isGuest: boolean;
}

/** Сколько первых рейтинговых партий идёт калибровка. */
export const RATING_PROVISIONAL_GAMES = 10;

/** Рейтинг до и после партии, целые числа. */
export interface RatingChange {
  before: number;
  after: number;
}

export interface Game {
  id: UUID;
  mode: GameMode;
  status: GameStatus;
  /** null = ИИ, второй игрок `local` или ещё не присоединился. */
  whiteId: UUID | null;
  blackId: UUID | null;
  white: PlayerInfo | null;
  black: PlayerInfo | null;
  /** Только для `vs_ai`. */
  aiLevel: AiLevel | null;
  timeControl: TimeControl | null;
  /** Обычно стартовая позиция. */
  initialFen: FEN;
  currentFen: FEN;
  pgn: string;
  result: GameResult;
  endReason: EndReason | null;
  /** Для `online`: короткий код в ссылке-приглашении. */
  inviteCode: string | null;
  /** online: кто предложил ничью и ждёт ответа. */
  drawOfferBy: Color | null;
  /** online: кто запросил отмену хода и ждёт ответа (CHE-104). */
  takebackOfferBy?: Color | null;
  /** online, `finished`: кто предложил реванш и ждёт ответа. Для `vs_ai`/`local` всегда `null`. */
  rematchOfferBy: Color | null;
  /** online, `finished`: соперник отказал, реванш в этой партии больше не предлагается. Для `vs_ai`/`local` — `false`. */
  rematchDeclined: boolean;
  /** online, `finished`: партия-реванш, созданная после согласия (по ней обновивший вкладку попадёт в неё). */
  rematchGameId: UUID | null;
  /**
   * online: остаток часов в мс на момент `clockRunningSince`. `null` — без часов
   * (без лимита, `vs_ai`, а также `local`, где часы на клиенте).
   */
  clock: { w: number; b: number } | null;
  /**
   * Серверное время, когда пошли текущие часы (стороны, чей ход). `null`, пока часы стоят:
   * до первого хода чёрных и после конца партии.
   */
  clockRunningSince: ISODate | null;
  createdAt: ISODate;
  updatedAt: ISODate;
  /** Когда партия закончилась; null, пока не `finished`. */
  finishedAt: ISODate | null;
  /** Партия на рейтинг (только `online`). Нет поля = false. */
  rated?: boolean;
  /** Только у `finished` на рейтинг, иначе null. */
  ratingChange?: { w: RatingChange; b: RatingChange } | null;
  /** `vs_ai`: сколько раз игрок отменял ход. `null` или нет поля — неизвестно (старая запись). */
  takebacks?: number | null;
}

/** Состояние публичной ссылки на разбор партии (CHE-248). */
export interface ReviewShare {
  /** Короткий публичный токен для `/review/{token}`; `null` — доступ закрыт. */
  token: string | null;
  /** Когда включили доступ; `null`, когда закрыт. */
  enabledAt: ISODate | null;
}

/** Минимум публичных данных об игроке на странице разбора по ссылке (CHE-248). */
export interface SharedReviewPlayer {
  displayName: string;
  avatar: AvatarId;
  /** Только для рейтинговой партии, иначе `null`. */
  rating: number | null;
}

/** Публичная партия для страницы `/review/{token}` без авторизации (CHE-248). */
export interface SharedGameReview {
  mode: 'online' | 'vs_ai';
  initialFen: FEN;
  result: GameResult;
  endReason: EndReason | null;
  timeControl: TimeControl | null;
  aiLevel: AiLevel | null;
  rated: boolean;
  ratingChange: { w: RatingChange; b: RatingChange } | null;
  finishedAt: ISODate | null;
  white: SharedReviewPlayer | null;
  black: SharedReviewPlayer | null;
  moves: UCI[];
}

export interface Move {
  gameId: UUID;
  /** Номер полухода: 1, 2, 3… */
  ply: number;
  san: SAN;
  uci: UCI;
  fenAfter: FEN;
  /** Остаток у сходившего после прибавки, мс. `null` — без часов. */
  clockMs: number | null;
  /** `vs_ai`: сколько сторона думала над ходом, мс. `null` или нет поля — неизвестно (старая запись, онлайн). */
  timeMs?: number | null;
  createdAt: ISODate;
}

/** Оценка позиции со стороны белых. `cp` — сантипешки, `mate` — мат в N (знак = чей мат). */
export type Eval = { type: 'cp'; value: number } | { type: 'mate'; value: number };

export const MOVE_CLASSES = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
  'forced',
] as const;
export type MoveClass = (typeof MOVE_CLASSES)[number];

export interface MoveAnalysis {
  ply: number;
  evalBefore: Eval;
  evalAfter: Eval;
  bestMove: UCI;
  /** Главная линия, до 8 полуходов. */
  bestLine: UCI[];
  classification: MoveClass;
}

export interface OpeningInfo {
  /** Код ECO, например `'C42'`. */
  eco: string;
  /** Название дебюта, например `'Русская партия'`. */
  name: string;
}

export interface Analysis {
  gameId: UUID;
  /** `ENGINE_NAME` из chess-core: 'stockfish-19-lite-wasm'. */
  engine: string;
  depth: number;
  moves: MoveAnalysis[];
  /** 0..100 */
  accuracy: { w: number; b: number };
  /** Дебют из базы ECO (для подписи в разборе и карточке). */
  opening?: OpeningInfo;
  /** Главная линия из финальной позиции, до 8 полуходов (шаг «Чем накажут» при зевке в последнем ходе, CHE-300). */
  finalBestLine?: UCI[];
  createdAt: ISODate;
}

// ───────────────────────── §3. REST API ─────────────────────────

/** Базовый путь REST API. */
export const API_BASE_PATH = '/api/v1' as const;

/** Заголовок каждого ответа REST с серверным временем (ISODate, мс, UTC). Для сдвига часов клиента. */
export const SERVER_NOW_HEADER = 'X-Server-Now' as const;

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  profile: Profile;
}

/** Ответ `POST /auth/google`. `created` — аккаунт создан сейчас (новый или из гостя), а не вход в существующий. */
export interface GoogleAuthResult extends AuthTokens {
  created: boolean;
}

export const API_ERROR_CODES = [
  'email_taken',
  'username_taken',
  'invalid_params',
  'invalid_credentials',
  'invalid_token',
  'not_found',
  'already_full',
  'not_your_turn',
  'illegal_move',
  'stale_ply',
  'game_over',
  'no_offer',
  'forbidden',
  /** Реванш: партия не в `finished` (`waiting`/`active`/`aborted`). */
  'game_not_finished',
  /** Реванш: соперник уже отказал в этой партии. */
  'rematch_declined',
  /** HTTP 401: нет токена, он просрочен или неверен. Клиент делает refresh и повторяет запрос. */
  'unauthorized',
  /** ID-токен Google не прошёл проверку. */
  'invalid_google_token',
  /** Этот Google привязан к другому игроку. */
  'google_taken',
  /** К аккаунту уже привязан другой Google. */
  'google_already_linked',
  /** HTTP 503: вход через Google не настроен на сервере или ключи Google недоступны. */
  'google_unavailable',
  /** HTTP 429 с заголовком `Retry-After` (секунды). */
  'too_many_requests',
  /** Друзья: заявки нет (отозвана, отклонена или её не было). */
  'no_request',
  /** Игрок не принимает заявки в друзья. */
  'requests_closed',
  /** Предел друзей или неотвеченных своих заявок. */
  'friend_limit',
  /** Вызвать на партию можно только друга. */
  'not_friends',
  /** Между игроками уже есть вызов, мой или встречный. */
  'challenge_exists',
  /** HTTP 403: рейтинговый режим выключен на сервере. */
  'rated_disabled',
  /** HTTP 403: прогресс и настройки на сервере есть только у аккаунта, гостю нужно войти. */
  'account_required',
  /** Прогресс: мозгов меньше цены, ничего не списано. */
  'not_enough_brains',
  /** Прогресс: уже получено, куплено или выбрано. */
  'already_claimed',
  /** Прогресс: условие не выполнено или такого не продают. */
  'not_available',
  /** Прогресс: цена не та, что видел игрок. */
  'price_changed',
  /** Прогресс гостя в этот аккаунт уже переносили. */
  'already_imported',
  /** Сумма переноса не та, что видел игрок: показать новый предрасчёт. */
  'import_changed',
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

/** Тело ответа HTTP 4xx. `code` — string по контракту; известные значения — `ApiErrorCode`. */
export interface ApiError {
  error: { code: ApiErrorCode | (string & {}); message: string };
}

/** Правила валидации регистрации (нарушение → `invalid_params`). email и username уникальны без учёта регистра. */
export const USERNAME_PATTERN = /^[A-Za-z0-9_]{3,20}$/;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 72;

/** Ник гостя: 1–16 символов Unicode после trim, без управляющих символов. */
export const DISPLAY_NAME_MAX_LENGTH = 16;
/** Проверка ника на клиенте по правилам `PATCH /me` (сервер проверяет сам). */
export const isValidDisplayName = (name: string): boolean => {
  const t = name.trim();
  const len = [...t].length;
  return len >= 1 && len <= DISPLAY_NAME_MAX_LENGTH && !/\p{Cc}/u.test(t);
};

/** Онлайн с часами: сколько ждём первый ход стороны, потом партия → `aborted`. Без лимита (`timeControl: null`) срока нет. */
export const FIRST_MOVE_TIMEOUT_MS = 30_000;
/** Онлайн: таймаут ожидания ответа соперника на запрос отмены хода (CHE-104/107). */
export const TAKEBACK_TIMEOUT_MS = 15_000;
/** Онлайн: сколько живёт партия в `waiting`, потом → `aborted`. */
export const INVITE_TTL_MS = 24 * 60 * 60 * 1000;
/** Без активности дольше этого игрок `idle`. */
export const IDLE_AFTER_MS = 60_000;
/** Клиент шлёт сигнал активности не чаще этого интервала. */
export const ACTIVITY_THROTTLE_MS = 15_000;

/** Почему приглашение закрыто, хотя вызов никто не принял: создатель отменил или прошло `INVITE_TTL_MS`. */
export const INVITE_CLOSE_REASONS = ['cancelled', 'expired'] as const;
export type InviteCloseReason = (typeof INVITE_CLOSE_REASONS)[number];

/** Ответ `GET /games/{id}/invite?code=...`: видно до входа в партию. */
export interface InvitePreview {
  gameId: UUID;
  /** О приглашении, а не о партии: `active` — место занято, даже если партия уже кончилась. */
  status: GameStatus;
  creator: PlayerInfo;
  creatorColor: Color;
  timeControl: TimeControl | null;
  /** Только у `aborted`; нет поля — сервер причину ещё не отдаёт. */
  closeReason?: InviteCloseReason | null;
}

/** Путь ссылки-приглашения в вебе: `/play/{id}?code={inviteCode}`. */
export const invitePath = (gameId: UUID, inviteCode: string): string =>
  `/play/${gameId}?code=${encodeURIComponent(inviteCode)}`;

// Запросы

/**
 * С заголовком `Authorization` гостя превращает гостя в обычный аккаунт (тот же profile.id),
 * без заголовка — создаёт новый.
 */
export interface RegisterRequest {
  email: string;
  password: string;
  username: string;
}
export interface LoginRequest {
  email: string;
  password: string;
}
/** Refresh-токен одноразовый: каждый вызов возвращает новую пару. */
export interface RefreshRequest {
  refreshToken: string;
}
/** Отзывает refresh-токен этого устройства. */
export interface LogoutRequest {
  refreshToken: string;
}
/** ID-токен Google Identity Services: вход (`POST /auth/google`) и привязка (`POST /me/google`). */
export interface GoogleTokenRequest {
  idToken: string;
}
/** Меняет только переданные поля. `username` — только для аккаунта (гость → `forbidden`). */
export interface UpdateProfileRequest {
  displayName?: string;
  avatar?: AvatarId;
  username?: string;
}
/** `timeControl` — пресет из `TIME_CONTROL_PRESETS`. */
export interface CreateGameRequest {
  mode: GameMode;
  aiLevel?: AiLevel;
  timeControl?: TimeControl;
  color?: Color | 'random';
}
export interface JoinGameRequest {
  inviteCode: string;
}
export interface MakeMoveRequest {
  uci: UCI;
  ply: number;
}
export const DRAW_ACTIONS = ['offer', 'accept', 'decline'] as const;
export type DrawAction = (typeof DRAW_ACTIONS)[number];
export interface DrawRequest {
  action: DrawAction;
}
/**
 * Отмена хода в активной онлайн-партии (CHE-104): `offer` — запросить, `accept`/`decline` — ответить,
 * `cancel` — отозвать свой запрос.
 */
export const TAKEBACK_ACTIONS = ['offer', 'accept', 'decline', 'cancel'] as const;
export type TakebackAction = (typeof TAKEBACK_ACTIONS)[number];
export interface TakebackRequest {
  action: TakebackAction;
}
/**
 * Реванш в онлайн-партии (`finished`). `offer` повторно — без изменений, встречный `offer` = согласие;
 * `accept`/`decline` — сопернику предложившего, `cancel` — предложившему.
 */
export const REMATCH_ACTIONS = ['offer', 'accept', 'decline', 'cancel'] as const;
export type RematchAction = (typeof REMATCH_ACTIONS)[number];
export interface RematchRequest {
  action: RematchAction;
}
/**
 * Законченная партия с ИИ целиком. `id` в пути придумывает клиент; повтор с тем же `id` ничего не меняет.
 * Только для аккаунта: гость → `forbidden`.
 */
export interface SaveGameRequest {
  aiLevel: AiLevel;
  /** Чьими фигурами играл игрок. */
  color: Color;
  timeControl: TimeControl | null;
  /** Вся партия от стартовой позиции, 1…`SAVED_GAME_MAX_PLIES` полуходов. */
  moves: UCI[];
  /** Кроме `'*'`. */
  result: GameResult;
  endReason: EndReason;
  finishedAt: ISODate;
  /** Время каждого хода из `moves`, мс: длина та же, целые 0…`MOVE_TIME_MAX_MS`. Нет — неизвестно. */
  moveTimesMs?: number[];
  /** Сколько раз игрок отменял ход, 0…`TAKEBACKS_MAX`. Нет — неизвестно. */
  takebacks?: number;
}
export const SAVED_GAME_MAX_PLIES = 1000;
/** Больше клиент не шлёт: обрезает до этого значения (24 часа). */
export const MOVE_TIME_MAX_MS = 24 * 60 * 60 * 1000;
export const TAKEBACKS_MAX = 1000;

/** Итог партии глазами игрока. */
export const PLAYER_OUTCOMES = ['win', 'loss', 'draw'] as const;
export type PlayerOutcome = (typeof PLAYER_OUTCOMES)[number];

/** Законченные партии, новые сверху. `limit` — 1–50, по умолчанию 20. */
export interface ListGamesQuery {
  mode?: Exclude<GameMode, 'local'>;
  result?: PlayerOutcome;
  /** `id` соперника. */
  opponent?: UUID;
  limit?: number;
  cursor?: string;
}

// Ответы

export interface MakeMoveResponse {
  game: Game;
  move: Move;
}
export interface GameWithMoves {
  game: Game;
  moves: Move[];
}
export interface ScoreLine {
  wins: number;
  draws: number;
  losses: number;
}
/** Счёт онлайн и против ИИ раздельно: итог партии с ИИ сервер принимает со слов клиента. */
export interface PlayerStats {
  online: ScoreLine;
  vsAi: ScoreLine;
}

/** Кто этот игрок мне: `outgoing` — я отправил заявку, `incoming` — он мне, `blocked` — я его заблокировал. */
export const FRIEND_RELATIONS = ['self', 'none', 'friend', 'incoming', 'outgoing', 'blocked'] as const;
export type FriendRelation = (typeof FRIEND_RELATIONS)[number];
export const FRIEND_ACTIONS = ['request', 'accept', 'decline', 'cancel', 'remove', 'block', 'unblock'] as const;
export type FriendAction = (typeof FRIEND_ACTIONS)[number];
export const CHALLENGE_ACTIONS = ['accept', 'decline', 'cancel'] as const;
export type ChallengeAction = (typeof CHALLENGE_ACTIONS)[number];
export const CHALLENGE_CLOSE_REASONS = ['accepted', 'declined', 'cancelled', 'expired'] as const;
export type ChallengeCloseReason = (typeof CHALLENGE_CLOSE_REASONS)[number];
/** Сколько действует вызов на партию. */
export const CHALLENGE_TTL_MS = 5 * 60_000;
export const PLAYER_SEARCH_MIN_LENGTH = 3;

export interface PlayerCard {
  player: PlayerInfo;
  relation: FriendRelation;
}
export interface PublicProfile extends PlayerCard {
  /** Принимает заявки в друзья. */
  requestsOpen: boolean;
  /** `null` — игрок скрыл историю и счёт. */
  stats: PlayerStats | null;
}
export interface Friend {
  player: PlayerInfo;
  online: boolean;
  since: ISODate;
}
export interface FriendRequest {
  player: PlayerInfo;
  createdAt: ISODate;
}
export interface Challenge {
  id: UUID;
  from: PlayerInfo;
  to: PlayerInfo;
  /** Цвет вызвавшего. */
  color: Color | 'random';
  timeControl: TimeControl | null;
  createdAt: ISODate;
  expiresAt: ISODate;
}
export interface FriendsState {
  friends: Friend[];
  incoming: FriendRequest[];
  outgoing: FriendRequest[];
  blocked: PlayerInfo[];
  /** И мои, и мне; только действующие. */
  challenges: Challenge[];
}
export interface CreateChallengeRequest {
  playerId: UUID;
  color: Color | 'random';
  timeControl: TimeControl | null;
}

export const HISTORY_VISIBILITIES = ['all', 'friends', 'nobody'] as const;
export type HistoryVisibility = (typeof HISTORY_VISIBILITIES)[number];
export const FRIEND_REQUEST_POLICIES = ['all', 'nobody'] as const;
export type FriendRequestPolicy = (typeof FRIEND_REQUEST_POLICIES)[number];
export interface PrivacySettings {
  history: HistoryVisibility;
  friendRequests: FriendRequestPolicy;
}

/** Настройки сервера для веба, доступны без токена. */
export interface AppConfig {
  /** Рейтинговый режим включён. */
  rated: boolean;
  /** Правило окна поиска. Нет поля — сервер его ещё не отдаёт, диапазон не показываем. */
  searchWindow?: SearchWindow;
}
/**
 * На сколько соперник может отличаться по рейтингу: `min(max, start + floor(ждём / everyMs) × step)`.
 * `start`, `step` и `max` — пункты рейтинга. Числа задаёт сервер (`app.rated.window`).
 */
export interface SearchWindow {
  start: number;
  step: number;
  everyMs: number;
  max: number;
}
/** Сколько поиск живёт без подписки на личный канал. */
export const SEARCH_OFFLINE_TIMEOUT_MS = 15_000;
export interface StartSearchRequest {
  /** Один из `RATED_TIME_CONTROLS`. */
  timeControl: TimeControl;
}
export interface MatchSearch {
  timeControl: TimeControl;
  startedAt: ISODate;
}
/** Поиск соперника для рейтинговой игры: на игрока один, все вкладки видят тот же. */
export interface SearchState {
  search: MatchSearch | null;
  /** Моя идущая рейтинговая партия: соперник найден. */
  gameId: UUID | null;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

/**
 * Карта эндпоинтов: ключ — `"МЕТОД путь"` (относительно API_BASE_PATH),
 * `req` — тело запроса (или query для GET), `res` — тело успешного ответа,
 * `errors` — коды ошибок из таблицы контракта.
 */
export interface ApiEndpoints {
  'POST /auth/guest': { req: void; res: AuthTokens; errors: 'too_many_requests' };
  'POST /auth/register': {
    req: RegisterRequest;
    res: AuthTokens;
    errors: 'email_taken' | 'username_taken' | 'invalid_params' | 'too_many_requests';
  };
  'POST /auth/login': { req: LoginRequest; res: AuthTokens; errors: 'invalid_credentials' | 'too_many_requests' };
  'POST /auth/google': {
    req: GoogleTokenRequest;
    res: GoogleAuthResult;
    errors: 'invalid_google_token' | 'email_taken' | 'google_unavailable' | 'too_many_requests';
  };
  'POST /auth/refresh': { req: RefreshRequest; res: AuthTokens; errors: 'invalid_token' };
  'POST /auth/logout': { req: LogoutRequest; res: void; errors: never };
  'GET /me': { req: void; res: Profile; errors: never };
  'PATCH /me': { req: UpdateProfileRequest; res: Profile; errors: 'invalid_params' | 'username_taken' | 'forbidden' };
  'POST /me/google': {
    req: GoogleTokenRequest;
    res: Profile;
    errors: 'invalid_google_token' | 'google_taken' | 'google_already_linked' | 'google_unavailable' | 'forbidden';
  };
  'POST /games': { req: CreateGameRequest; res: Game; errors: 'invalid_params' };
  'GET /games/{id}/invite': { req: { code: string }; res: InvitePreview; errors: 'not_found' };
  'POST /games/{id}/join': { req: JoinGameRequest; res: Game; errors: 'not_found' | 'already_full' };
  'POST /games/{id}/abort': { req: void; res: Game; errors: 'forbidden' };
  'POST /games/{id}/moves': {
    req: MakeMoveRequest;
    res: MakeMoveResponse;
    errors: 'not_your_turn' | 'illegal_move' | 'stale_ply' | 'game_over';
  };
  'POST /games/{id}/resign': { req: void; res: Game; errors: 'game_over' };
  'POST /games/{id}/draw': { req: DrawRequest; res: Game; errors: 'no_offer' | 'game_over' };
  'POST /games/{id}/takeback': { req: TakebackRequest; res: GameWithMoves; errors: 'no_offer' | 'game_over' | 'invalid_params' };
  'POST /games/{id}/rematch': {
    req: RematchRequest;
    res: Game;
    errors: 'no_offer' | 'game_not_finished' | 'rematch_declined' | 'forbidden';
  };
  'PUT /games/{id}': { req: SaveGameRequest; res: Game; errors: 'invalid_params' | 'illegal_move' | 'forbidden' };
  'GET /games/{id}': { req: void; res: GameWithMoves; errors: 'not_found' };
  'GET /me/games': { req: ListGamesQuery; res: Page<Game>; errors: 'invalid_params' };
  'GET /me/stats': { req: void; res: PlayerStats; errors: never };
  'GET /players': {
    req: { q: string };
    res: { items: PlayerCard[] };
    errors: 'invalid_params' | 'forbidden' | 'too_many_requests';
  };
  'GET /players/{id}': { req: void; res: PublicProfile; errors: 'not_found' };
  'GET /players/{id}/games': {
    req: ListGamesQuery;
    res: Page<Game>;
    errors: 'not_found' | 'forbidden' | 'invalid_params';
  };
  'GET /me/friends': { req: void; res: FriendsState; errors: 'forbidden' };
  'POST /me/friends/{playerId}': {
    req: { action: FriendAction };
    res: FriendsState;
    errors: 'not_found' | 'forbidden' | 'no_request' | 'requests_closed' | 'friend_limit' | 'too_many_requests';
  };
  'POST /me/challenges': {
    req: CreateChallengeRequest;
    res: Challenge;
    errors: 'not_friends' | 'challenge_exists' | 'invalid_params' | 'forbidden' | 'too_many_requests';
  };
  'POST /me/challenges/{id}': {
    req: { action: ChallengeAction };
    res: { gameId: UUID | null };
    errors: 'not_found' | 'forbidden';
  };
  'GET /me/privacy': { req: void; res: PrivacySettings; errors: 'forbidden' };
  'PATCH /me/privacy': { req: Partial<PrivacySettings>; res: PrivacySettings; errors: 'invalid_params' | 'forbidden' };
  'GET /me/progress': { req: { timeZone?: string }; res: PlayerProgress; errors: 'account_required' };
  'POST /me/progress/actions': {
    req: ProgressActionRequest;
    res: ProgressActionResult;
    errors:
      | 'account_required'
      | 'invalid_params'
      | 'not_found'
      | 'not_enough_brains'
      | 'already_claimed'
      | 'not_available'
      | 'price_changed';
  };
  'GET /me/checks': { req: { gameId: UUID }; res: { items: MoveCheck[] }; errors: 'account_required' | 'invalid_params' };
  'POST /me/progress/import/preview': {
    req: GuestProgress;
    res: GuestImport;
    errors: 'account_required' | 'invalid_params';
  };
  'POST /me/progress/import': {
    req: GuestImportRequest;
    res: GuestImportResult;
    errors: 'account_required' | 'invalid_params' | 'already_imported' | 'import_changed';
  };
  'GET /me/settings': { req: void; res: { settings: AccountSettings | null }; errors: 'account_required' };
  'PATCH /me/settings': {
    req: Partial<AccountSettings>;
    res: { settings: AccountSettings };
    errors: 'account_required' | 'invalid_params';
  };
  'DELETE /me': { req: void; res: void; errors: 'forbidden' };
  'GET /config': { req: void; res: AppConfig; errors: never };
  'GET /me/search': { req: void; res: SearchState; errors: 'forbidden' };
  'POST /me/search': {
    req: StartSearchRequest;
    res: SearchState;
    errors: 'invalid_params' | 'forbidden' | 'rated_disabled';
  };
  'DELETE /me/search': { req: void; res: SearchState; errors: 'forbidden' };
  /** Публичная ссылка на разбор партии (CHE-248): ничего не публикуется по умолчанию. */
  'GET /games/{id}/share': { req: void; res: ReviewShare; errors: 'not_found' };
  'POST /games/{id}/share': { req: void; res: ReviewShare; errors: 'not_found' | 'game_not_finished' };
  'DELETE /games/{id}/share': { req: void; res: ReviewShare; errors: 'not_found' };
  'GET /review/{token}': { req: void; res: SharedGameReview; errors: 'not_found' };
  /** Оба зарезервированы на v1.0.5+: в v1.0 сервер их не реализует (разбор считается у каждого клиента). */
  'PUT /games/{id}/analysis': { req: Analysis; res: Analysis; errors: 'not_found' };
  'GET /games/{id}/analysis': { req: void; res: Analysis; errors: 'not_found' };
}
export type ApiEndpoint = keyof ApiEndpoints;

// ───────────────────────── §4. WebSocket ─────────────────────────

/** STOMP-эндпоинт. */
export const WS_PATH = '/ws' as const;
/** Топик событий партии. */
export const gameTopic = (gameId: UUID): string => `/topic/games/${gameId}`;
/** STOMP-назначение сигнала активности (`SEND`, тело `ActivityMessage`). */
export const gameActivityDestination = (gameId: UUID): string => `/app/games/${gameId}/activity`;
/** STOMP-назначение эмоции (`SEND`, тело `ReactionMessage`). */
export const gameReactionDestination = (gameId: UUID): string => `/app/games/${gameId}/reaction`;

/** Тело `SEND /app/games/{id}/activity`: `true` — активность, `false` — вкладка скрыта. */
export interface ActivityMessage {
  active: boolean;
}

/** Тело `SEND /app/games/{id}/reaction`. */
export interface ReactionMessage {
  code: ReactionId;
}

/** Каждое событие несёт `serverNow` — серверное время отправки (для сдвига часов клиента). */
export type GameEvent = (
  | {
      type: 'move';
      move: Move;
      game: Pick<Game, 'currentFen' | 'status' | 'result' | 'endReason' | 'clock' | 'clockRunningSince' | 'ratingChange'>;
    }
  | { type: 'joined'; game: Game }
  | { type: 'draw_offer'; by: Color }
  /** `by` — цвет отклонившего. */
  | { type: 'draw_declined'; by: Color }
  /** Онлайн-отмена хода (CHE-104): запрос, отзыв, отказ и принятый откат позиции. */
  | { type: 'takeback_offer'; by: Color }
  | { type: 'takeback_cancelled'; by: Color }
  | { type: 'takeback_declined'; by: Color }
  | { type: 'takeback'; by: Color; game: Game; moves: Move[] }
  | { type: 'game_over'; game: Game }
  | { type: 'presence'; status: { w: PresenceStatus; b: PresenceStatus } }
  /** Реванш (топик законченной партии); `by` — цвет в ней. */
  | { type: 'rematch_offer'; by: Color }
  /** Предложивший отозвал предложение. */
  | { type: 'rematch_cancelled'; by: Color }
  /** Соперник отказал — окончательно для этой партии. */
  | { type: 'rematch_declined'; by: Color }
  /** Создана партия-реванш: клиент переходит на `/play/{gameId}`. */
  | { type: 'rematch'; gameId: UUID }
  /** Эмоция игрока; приходит обоим, `by` — кто отправил. */
  | { type: 'reaction'; by: Color; code: ReactionId }
) & { serverNow: ISODate };

export type GameEventType = GameEvent['type'];

/** Личный канал игрока: подписаться может только он сам и только с аккаунтом. */
export const playerTopic = (playerId: UUID): string => `/topic/players/${playerId}`;
/** Страница игрока, она же ссылка «добавь меня». */
export const playerPath = (playerId: UUID): string => `/player/${playerId}`;

export type PlayerEvent = (
  /** Изменились друзья, заявки, блокировки или вызовы: перечитать `GET /me/friends`. */
  | { type: 'friends_changed' }
  | { type: 'friend_online'; playerId: UUID; online: boolean }
  /** Уходит обоим; `playerId` — второй игрок, `gameId` — только у `accepted`. */
  | { type: 'challenge_closed'; challengeId: UUID; playerId: UUID; reason: ChallengeCloseReason; gameId: UUID | null }
  /** Поиск соперника начат или снят: перечитать `GET /me/search`. */
  | { type: 'search_changed' }
  /** Соперник найден: переход на `/play/{gameId}`. */
  | { type: 'match_found'; gameId: UUID }
  /** Изменился прогресс аккаунта: перечитать `GET /me/progress`. */
  | { type: 'progress_changed' }
  /** Изменились общие настройки: перечитать `GET /me/settings`. */
  | { type: 'settings_changed' }
) & { serverNow: ISODate };
export type PlayerEventType = PlayerEvent['type'];
