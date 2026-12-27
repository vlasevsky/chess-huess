# Контракт (черновик v0.18)

Общий для всех ролей. Изменения — отдельным PR `contract: ...`. Типы дублируются в `packages/contract/src/index.ts` (TS) и в DTO сервера `server/` (Java).

## 1. Базовые типы

```ts
type Color = 'w' | 'b';
type FEN = string;            // стандартная FEN-строка
type SAN = string;            // 'Nf3', 'exd5', 'O-O', 'e8=Q+'
type UCI = string;            // 'g1f3', 'e7e8q'
type UUID = string;
type ISODate = string;

type GameMode = 'vs_ai' | 'local' | 'online';
type GameStatus = 'waiting' | 'active' | 'finished' | 'aborted';
type GameResult = '1-0' | '0-1' | '1/2-1/2' | '*';
type EndReason =
  | 'checkmate' | 'resign' | 'timeout' | 'stalemate'
  | 'insufficient_material' | 'threefold' | 'fifty_moves'
  | 'agreement' | 'abandoned';

interface TimeControl { initialSec: number; incrementSec: number } // null = без часов
type AiLevel = 1 | 2 | 3 | 4 | 5;        // Ученик, Подмастерье, Чародей, Мастер, Архимаг (§5)
type AvatarId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10
  | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20; // номер монстра в альбоме
type PresenceStatus = 'online' | 'idle' | 'offline';
type ReactionId = 'gl' | 'wow' | 'oops'; // эмоции в онлайн-партии (§4)
```

Пресеты контроля времени (минуты + секунды прибавки за ход): `1+1`, `3+2`, `5+0`, `10+0` и «Без лимита» (`timeControl: null`). Например, `3+2` = `{ initialSec: 180, incrementSec: 2 }`. Другие значения сервер не принимает (`invalid_params`).

`abandoned` в v1.0 не используется: партию заканчивают только правила, часы, сдача и ничья (§4, «Присутствие»). Значение оставлено в `EndReason` на будущее.

## 2. Модели данных (PostgreSQL, JSON-представление в API)

```ts
interface Profile {
  id: UUID;
  username: string;
  isGuest: boolean;
  displayName: string;      // ник для UI, 1–16 символов, по умолчанию «Игрок #NNN»
  avatar: AvatarId;         // по умолчанию 1
  avatarUrl: string | null; // задел под загруженные аватары, в v1.0 всегда null
  rating: number;           // Glicko-2, по умолчанию 1200; меняют только рейтинговые партии
  ratingProvisional?: boolean; // калибровка: рейтинговых партий меньше 10; в UI рейтинг только цифрами, в итоге партии строка «Первые 10 партий рейтинг уточняется»; нет поля = false
  createdAt: ISODate;
  email: string | null;     // null у гостя; видит только сам игрок
  hasPassword: boolean;     // можно войти по почте и паролю
  hasGoogle: boolean;       // привязан вход через Google
}

interface Game {
  id: UUID;
  mode: GameMode;
  status: GameStatus;
  whiteId: UUID | null;     // null = ИИ, второй игрок local или ещё не присоединился
  blackId: UUID | null;
  white: PlayerInfo | null; // то же, что whiteId, но с именем и рейтингом для плашек
  black: PlayerInfo | null;
  aiLevel: AiLevel | null;  // только для vs_ai
  timeControl: TimeControl | null;
  initialFen: FEN;          // обычно стартовая позиция
  currentFen: FEN;
  pgn: string;
  result: GameResult;
  endReason: EndReason | null;
  inviteCode: string | null; // для online, короткий код в ссылке
  drawOfferBy: Color | null; // online: кто предложил ничью и ждёт ответа
  takebackOfferBy?: Color | null; // online (нерейтинговая): кто предложил отмену хода и ждёт ответа
  rematchOfferBy: Color | null; // online, finished: кто предложил реванш и ждёт ответа
  rematchDeclined: boolean;     // online, finished: соперник отказал, реванш в этой партии больше не предлагается
  rematchGameId: UUID | null;   // online, finished: партия-реванш, созданная после согласия
  clock: { w: number; b: number } | null; // online: остаток в мс на момент clockRunningSince; null = без часов
  clockRunningSince: ISODate | null;      // серверное время, когда пошли текущие часы; null, пока часы стоят
  createdAt: ISODate;
  updatedAt: ISODate;
  finishedAt: ISODate | null; // когда партия закончилась; null, пока не `finished`
  rated?: boolean;            // партия на рейтинг (только online); нет поля = false
  ratingChange?: { w: RatingChange; b: RatingChange } | null; // только у `finished` на рейтинг, иначе null
  takebacks?: number | null;  // vs_ai: сколько раз игрок отменял ход; null или нет поля = неизвестно
}

interface PlayerInfo {
  id: UUID;
  username: string;         // технический (`guest_…`), в UI не показывается
  displayName: string;
  avatar: AvatarId;
  rating: number;
  ratingProvisional?: boolean; // как в Profile
  isGuest: boolean;
}

interface RatingChange { before: number; after: number } // целые, изменение = after − before

interface Move {
  gameId: UUID;
  ply: number;              // 1, 2, 3... (полуход)
  san: SAN;
  uci: UCI;
  fenAfter: FEN;
  clockMs: number | null;   // остаток у сходившего после прибавки, мс; null = без часов
  timeMs?: number | null;   // vs_ai: сколько сторона думала, мс; null или нет поля = неизвестно
  createdAt: ISODate;
}

interface OpeningInfo {
  eco: string;              // код ECO, например 'C42'
  name: string;             // название дебюта, например 'Русская партия'
}

interface Analysis {
  gameId: UUID;
  engine: string;           // 'stockfish-19-lite-wasm'
  depth: number;
  moves: MoveAnalysis[];
  accuracy: { w: number; b: number }; // 0..100
  opening?: OpeningInfo;    // дебют из базы ECO (например, «C42 Русская партия»)
  finalBestLine?: UCI[];    // лучшая линия из финальной позиции, до 8 полуходов (шаг «Чем накажут» после зевка на последнем ходе)
  createdAt: ISODate;
}

interface MoveAnalysis {
  ply: number;
  evalBefore: Eval;
  evalAfter: Eval;
  bestMove: UCI;
  bestLine: UCI[];          // главная линия, до 8 полуходов
  classification: MoveClass;
}

type Eval = { type: 'cp'; value: number } | { type: 'mate'; value: number }; // со стороны белых
type MoveClass =
  | 'brilliant' | 'great' | 'best' | 'excellent' | 'good' | 'book'
  | 'inaccuracy' | 'mistake' | 'miss' | 'blunder' | 'forced';
```

Таблицы: `users`, `games`, `moves`, `analyses`, `friendships`, `friend_requests`, `blocks`, `challenges`; прогресс аккаунта — `player_progress`, `brain_operations`, `player_monsters`, `player_skins`, `album_rewards`, `daily_quests`, `daily_puzzles`, `move_checks` (состав колонок решает сервер, CHE-224). Доступ: партию читают только её участники; ходы онлайн-партии пишет только сервер после проверки. Законченную партию с ИИ клиент сохраняет целиком (`PUT /games/{id}`, §3 «История и статистика»); партии `local` живут только в браузере.

## 3. REST API (Spring Boot)

Базовый путь `/api/v1`. Аутентификация: `Authorization: Bearer <accessToken>` (JWT, 15 мин) + refresh-токен (30 дней). Гость получает токен через `POST /auth/guest` и позже может превратить аккаунт в обычный.

| Метод и путь | Вход | Выход | Ошибки |
|---|---|---|---|
| `POST /auth/guest` | — | `AuthTokens` | `too_many_requests` |
| `POST /auth/register` | `{ email, password, username }` | `AuthTokens` | `email_taken`, `username_taken`, `invalid_params`, `too_many_requests` |
| `POST /auth/login` | `{ email, password }` | `AuthTokens` | `invalid_credentials`, `too_many_requests` |
| `POST /auth/google` | `{ idToken }` | `GoogleAuthResult` | `invalid_google_token`, `email_taken`, `google_unavailable`, `too_many_requests` |
| `POST /auth/refresh` | `{ refreshToken }` | `AuthTokens` | `invalid_token` |
| `POST /auth/logout` | `{ refreshToken }` | — (204) | |
| `GET  /me` | — | `Profile` | |
| `PATCH /me` | `{ displayName?, avatar?, username? }` | `Profile` | `invalid_params`, `username_taken`, `forbidden` |
| `POST /me/google` | `{ idToken }` | `Profile` | `invalid_google_token`, `google_taken`, `google_already_linked`, `google_unavailable`, `forbidden` |
| `POST /games` | `{ mode, aiLevel?, timeControl?, color?: Color \| 'random' }` | `Game` | `invalid_params` |
| `GET  /games/{id}/invite?code` | — | `InvitePreview` | `not_found` |
| `POST /games/{id}/join` | `{ inviteCode }` | `Game` | `not_found`, `already_full` |
| `POST /games/{id}/abort` | — | `Game` | `forbidden` |
| `POST /games/{id}/moves` | `{ uci, ply }` | `{ game: Game, move: Move }` | `not_your_turn`, `illegal_move`, `stale_ply`, `game_over` |
| `POST /games/{id}/resign` | — | `Game` | `game_over` |
| `POST /games/{id}/draw` | `{ action: 'offer' \| 'accept' \| 'decline' }` | `Game` | `no_offer`, `game_over` |
| `POST /games/{id}/takeback` | `{ action: 'offer' \| 'accept' \| 'decline' \| 'cancel' }` | `{ game: Game, moves: Move[] }` | `no_offer`, `game_over`, `invalid_params`, `forbidden` |
| `POST /games/{id}/rematch` | `{ action: 'offer' \| 'accept' \| 'decline' \| 'cancel' }` | `Game` | `no_offer`, `game_not_finished`, `rematch_declined`, `forbidden` |
| `PUT  /games/{id}` | `SaveGameRequest` (законченная партия с ИИ) | `Game` | `invalid_params`, `illegal_move`, `forbidden` |
| `GET  /games/{id}` | — | `{ game: Game, moves: Move[] }` | `not_found` |
| `GET  /me/games?mode&result&opponent&limit&cursor` | — | `{ items: Game[], nextCursor: string \| null }` | `invalid_params` |
| `GET  /me/stats` | — | `PlayerStats` | |
| `GET  /players?q` | — | `{ items: PlayerCard[] }` | `invalid_params`, `forbidden`, `too_many_requests` |
| `GET  /players/{id}` | — | `PublicProfile` | `not_found` |
| `GET  /players/{id}/games?mode&result&opponent&limit&cursor` | — | `{ items: Game[], nextCursor: string \| null }` | `not_found`, `forbidden`, `invalid_params` |
| `GET  /me/friends` | — | `FriendsState` | `forbidden` |
| `POST /me/friends/{playerId}` | `{ action: FriendAction }` | `FriendsState` | `not_found`, `forbidden`, `no_request`, `requests_closed`, `friend_limit`, `too_many_requests` |
| `POST /me/challenges` | `{ playerId, color: Color \| 'random', timeControl }` | `Challenge` | `not_friends`, `challenge_exists`, `invalid_params`, `forbidden`, `too_many_requests` |
| `POST /me/challenges/{id}` | `{ action: ChallengeAction }` | `{ gameId: UUID \| null }` | `not_found`, `forbidden` |
| `GET  /me/privacy` | — | `PrivacySettings` | `forbidden` |
| `PATCH /me/privacy` | `{ history?, friendRequests? }` | `PrivacySettings` | `invalid_params`, `forbidden` |
| `GET  /me/progress?timeZone` | — | `PlayerProgress` | `account_required` |
| `POST /me/progress/actions` | `{ opId, action: ProgressAction }` | `ProgressActionResult` | `account_required`, `invalid_params`, `not_found`, `not_enough_brains`, `already_claimed`, `not_available`, `price_changed` |
| `GET  /me/checks?gameId` | — | `{ items: MoveCheck[] }` | `account_required`, `invalid_params` |
| `POST /me/progress/import/preview` | `GuestProgress` | `GuestImport` | `account_required`, `invalid_params` |
| `POST /me/progress/import` | `GuestImportRequest` | `GuestImportResult` | `account_required`, `invalid_params`, `already_imported`, `import_changed` |
| `GET  /me/settings` | — | `{ settings: AccountSettings \| null }` | `account_required` |
| `PATCH /me/settings` | `Partial<AccountSettings>` | `{ settings: AccountSettings }` | `account_required`, `invalid_params` |
| `DELETE /me` | — | — (204) | `forbidden` |
| `GET  /config` | — | `AppConfig` | |
| `GET  /me/search` | — | `SearchState` | `forbidden` |
| `POST /me/search` | `{ timeControl }` | `SearchState` | `invalid_params`, `forbidden`, `rated_disabled` |
| `DELETE /me/search` | — | `SearchState` | `forbidden` |
| `PUT  /games/{id}/analysis` | `Analysis` | `Analysis` | `not_found` |
| `GET  /games/{id}/analysis` | — | `Analysis` | `not_found` |

`PUT/GET /games/{id}/analysis` зарезервированы на v1.0.5+: в v1.0 сервер их не реализует, разбор не хранится и не передаётся (§5, «Детерминизм разбора»).

```ts
interface AuthTokens { accessToken: string; refreshToken: string; profile: Profile }
interface GoogleAuthResult extends AuthTokens { created: boolean } // true — аккаунт создан сейчас (новый или из гостя)
interface InvitePreview {
  gameId: UUID;
  status: GameStatus;
  creator: PlayerInfo;
  creatorColor: Color;
  timeControl: TimeControl | null;
  closeReason?: InviteCloseReason | null; // почему закрыто: только у `aborted`, иначе null; нет поля = сервер причину ещё не отдаёт
}
type InviteCloseReason = 'cancelled' | 'expired'; // создатель отменил или прошло 24 часа
interface SaveGameRequest {
  aiLevel: AiLevel;
  color: Color;                    // чьими фигурами играл игрок
  timeControl: TimeControl | null; // пресет §1 или null
  moves: UCI[];                    // вся партия от стартовой позиции, 1–1000 полуходов
  result: GameResult;              // кроме '*'
  endReason: EndReason;
  finishedAt: ISODate;             // когда партия закончилась на устройстве
  moveTimesMs?: number[];          // время каждого хода из moves, мс; нет = неизвестно
  takebacks?: number;              // сколько раз игрок отменял ход; нет = неизвестно
}
type PlayerOutcome = 'win' | 'loss' | 'draw'; // итог глазами игрока
interface ScoreLine { wins: number; draws: number; losses: number }
interface PlayerStats { online: ScoreLine; vsAi: ScoreLine }

// Кто этот игрок мне: outgoing — я отправил заявку, incoming — он мне, blocked — я его заблокировал.
type FriendRelation = 'self' | 'none' | 'friend' | 'incoming' | 'outgoing' | 'blocked';
type FriendAction = 'request' | 'accept' | 'decline' | 'cancel' | 'remove' | 'block' | 'unblock';
type ChallengeAction = 'accept' | 'decline' | 'cancel';
interface PlayerCard { player: PlayerInfo; relation: FriendRelation }
interface PublicProfile extends PlayerCard {
  requestsOpen: boolean;           // принимает заявки в друзья
  stats: PlayerStats | null;       // null — игрок скрыл историю и счёт
}
interface Friend { player: PlayerInfo; online: boolean; since: ISODate }
interface FriendRequest { player: PlayerInfo; createdAt: ISODate }
interface Challenge {
  id: UUID;
  from: PlayerInfo;                // кто вызвал
  to: PlayerInfo;
  color: Color | 'random';         // цвет вызвавшего
  timeControl: TimeControl | null;
  createdAt: ISODate;
  expiresAt: ISODate;
}
interface FriendsState {
  friends: Friend[];               // сначала «в сети», потом по нику
  incoming: FriendRequest[];       // новые сверху
  outgoing: FriendRequest[];
  blocked: PlayerInfo[];
  challenges: Challenge[];         // и мои, и мне; только действующие
}
type HistoryVisibility = 'all' | 'friends' | 'nobody';
type FriendRequestPolicy = 'all' | 'nobody';
interface PrivacySettings { history: HistoryVisibility; friendRequests: FriendRequestPolicy }

interface AppConfig {
  rated: boolean;                  // рейтинговый режим включён
  searchWindow?: SearchWindow;     // правило окна поиска; нет поля = сервер его ещё не отдаёт
}
interface SearchWindow { start: number; step: number; everyMs: number; max: number } // start, step, max — пункты рейтинга
interface MatchSearch { timeControl: TimeControl; startedAt: ISODate }
interface SearchState {
  search: MatchSearch | null;      // идущий поиск
  gameId: UUID | null;             // моя идущая рейтинговая партия: соперник найден
}
```

Серверное время: каждый ответ REST (и успешный, и с ошибкой) несёт заголовок `X-Server-Now: ISODate` (миллисекунды, UTC; сервер отдаёт его в `Access-Control-Expose-Headers`). По нему и по `serverNow` в событиях WebSocket клиент считает сдвиг своих часов от сервера (§4, «Часы»).

Детали онлайн-партий:
- **Создание:** `POST /games { mode: 'online', color, timeControl? }` → `status: 'waiting'`, создатель занимает выбранный цвет (`random` — случайный, по умолчанию), `inviteCode` — 8 символов `[a-z0-9]`. Ссылка-приглашение веба: `/play/{id}?code={inviteCode}`.
- **Срок приглашения:** партия в `waiting` живёт 24 часа с `createdAt`, потом сервер переводит её в `aborted` (`result: '*'`, `endReason: null`) и шлёт `game_over`. `GET /games/{id}/invite` у такой партии отдаёт `status: 'aborted'` и `closeReason: 'expired'`. Закрытая вкладка создателя ссылку не ломает: партия ждёт, пока не истечёт срок или создатель её не отменит.
- **Превью:** `GET /games/{id}/invite?code=...` доступен любому вошедшему (в т.ч. гостю) с верным кодом, даже если он не участник. Неверный код → `not_found`. `status` говорит только о самом приглашении:
  - `waiting` — место свободно, вызов можно принять;
  - `active` — место занято. Так отвечает и законченная, и отменённая после входа партия: как она идёт и чем кончилась, по ссылке не узнать;
  - `aborted` — вызов никто не принял, `closeReason`: `cancelled` — создатель отменил, `expired` — прошло 24 часа. Поля нет (прежний сервер) — веб показывает общий текст.
- **Вход:** `POST /games/{id}/join` занимает свободный цвет и переводит партию в `active`. Повторный вызов участником возвращает партию без изменений. Занято или партия не `waiting` → `already_full`; занято место, отменено приглашение или вышел срок, говорит превью.
- **Отмена:** `POST /games/{id}/abort` — только создатель и только в `waiting`, иначе `forbidden`. Партия → `aborted`, в топик уходит `game_over`. Отмена и вход друга одновременно: срабатывает то, что пришло первым, второе получает `forbidden` или `already_full`. Создатель различает отмену и срок по своей партии: у истёкшей `updatedAt` не раньше `createdAt` + 24 часа.
- **Ход:** `ply` — номер полухода, который делает игрок (первый ход белых — 1). Не совпал с ожидаемым → `stale_ply`. Нелегальный ход, в том числе превращение без фигуры (`e7e8`) → `illegal_move`. Конец партии (мат, пат, недостаток материала, троекратное повторение, 50 ходов) сервер определяет сам.
- **Ничья:** `offer` ставит `drawOfferBy`; повторное `offer` того же игрока ничего не меняет, встречное `offer` соперника = согласие. Любой ход снимает предложение. `accept`/`decline` — только соперник предложившего, иначе `no_offer`.
- **Отмена хода (takeback):** только в активной нерейтинговой онлайн-партии (в рейтинговой → `forbidden`, в завершённой → `game_over`).
  - `offer` требует хотя бы один сделанный ход просящей стороны (минимум 1 полуход для белых, 2 для чёрных, иначе `invalid_params`); ставит `takebackOfferBy` и шлёт `takeback_offer`. Повторное `offer` того же игрока ничего не меняет, встречное `offer` соперника = согласие. Любой ход снимает предложение.
  - `accept`/`decline` — только соперник предложившего, `cancel` — только предложивший; нет предложения или не тот игрок → `no_offer`.
  - Согласие (`accept` или встречное `offer`) откатывает 1 полуход (если только что сходил просивший) или 2 полухода (если соперник уже ответил), пересчитывает `currentFen`/`pgn`, возвращает `{ game, moves }` и рассылает событие `takeback`.
- **Реванш:** только в `finished`; партия в `waiting`/`active`/`aborted` → `game_not_finished` (отменённую партию не переиграть).
  - `offer` ставит `rematchOfferBy`; повторное `offer` того же игрока ничего не меняет, встречное `offer` соперника = согласие. После отказа (`rematchDeclined: true`) `offer` → `rematch_declined`.
  - `accept`/`decline` — только соперник предложившего, `cancel` — только предложивший; нет предложения или не тот игрок → `no_offer`. `cancel` снимает `rematchOfferBy`, предложить можно снова, без лимита. `decline` снимает `rematchOfferBy` и ставит `rematchDeclined: true` — окончательно для этой партии.
  - Согласие (`accept` или встречное `offer`) создаёт новую партию: `online`, сразу `active`, тот же `timeControl` (включая `null`), цвета поменяны, `inviteCode: null`, стартовая позиция, `clock = { w: initial, b: initial }` или `null`, `clockRunningSince: null`. «30 с на первый ход» белых считается от её `createdAt` (без лимита срока нет, §4). В старой партии `rematchGameId` = id новой, `rematchOfferBy: null`. Ответ — старая партия.
  - После создания реванша `offer`/`accept` любого участника возвращают старую партию без изменений (с тем же `rematchGameId`), `decline`/`cancel` → `no_offer`. Цепочки реваншей не ограничены, счёта серии в v1.0 нет.
  - Срока у предложения нет: сервер не снимает его, даже если соперник ушёл. Если согласие пришло, когда предложивший ушёл, партия всё равно создаётся; он попадёт в неё по `rematchGameId` (`GET` старой партии), иначе её отменит «30 с на первый ход» — без поражения. Партия без лимита ждёт его сколько угодно.
  - Для `vs_ai`/`local` поля реванша всегда `null`/`false`, эндпоинт → `forbidden`. Реванш там — новая партия на клиенте: против ИИ тот же `aiLevel`, цвет игрока меняется на противоположный фактическому; на одном экране тот же `timeControl`, цвета не меняются.
- **Только online:** ходы, сдача, ничья и реванш через сервер есть только у `online`; для `vs_ai`/`local` → `forbidden`. Вошедший пользователь, который не играет в партии, получает `not_found`.
- **Часы:** `timeControl` — один из пресетов §1 или `null`. У `vs_ai` и `local` (Pass & Play) `timeControl` сохраняется в партии, а часы целиком на клиенте (`chess-core`/стор): сервер в них не участвует, `clock` и `clockRunningSince` у такой партии `null`. Правила онлайн-часов — §4, «Часы».

История и статистика:
- **Сохранение партии с ИИ:** `id` придумывает клиент (UUID). Партия идёт целиком на устройстве, на сервер уходит один раз, уже законченной; `POST /games` для неё не нужен. Ответ — `Game` со `status: 'finished'`, `createdAt` = `finishedAt`; время из будущего или до 2025 года (сбились часы устройства) сервер заменяет на своё.
- **Повтор безопасен:** если партия с этим `id` уже сохранена этим же игроком, сервер отвечает ею и ничего не меняет, даже если тело другое. `id` занят чем-то ещё (чужая партия, онлайн-партия) → `forbidden`.
- **Проверка:** сервер проигрывает ходы от стартовой позиции. Нелегальный ход или ход после конца партии → `illegal_move`. Если партия закончилась по правилам, `result` и `endReason` обязаны совпасть с позицией. Иначе причина — только `resign` (сдаётся игрок, ИИ не сдаётся), `timeout` (проиграла сторона, чей ход, или ничья) или `agreement` (ничья). Остальное → `invalid_params`.
- **Время ходов и отмены:** `moveTimesMs` — сколько думала сторона над каждым ходом из `moves`, целые числа от 0 до 86 400 000 (24 часа, большее клиент обрезает), длина как у `moves`. Отменённые ходы и их время не передаются. `takebacks` — целое 0–1000. Иначе → `invalid_params`. Полей нет — партия сохраняется как раньше, а `Move.timeMs` и `Game.takebacks` равны `null`: так читаются и старые записи. `Move.clockMs` у партии с ИИ всегда `null`.
- **Короткие партии:** сохраняется любая законченная партия с ИИ от 1 полухода. Разбирать ли её, решает клиент. Свободная доска в историю не попадает.
- **Только аккаунт:** гость → `forbidden`. Его партии с ИИ остаются в браузере и переезжают в аккаунт после регистрации или входа.
- **`GET /me/games`:** только `finished`, новые сверху (`finishedAt`). Фильтры: `mode` — `online` или `vs_ai`; `result` — `win`, `loss`, `draw` глазами игрока; `opponent` — `id` соперника. `limit` 1–50, по умолчанию 20. `cursor` — непрозрачная строка из `nextCursor`; `null` — страниц больше нет. Неверное значение → `invalid_params`. Доступно и гостю: он видит свои онлайн-партии.
- **`GET /me/stats`:** победы, ничьи и поражения отдельно онлайн и против ИИ. Итог партии с ИИ сервер принимает со слов клиента, поэтому в онлайн-счёт и рейтинг он не попадает никогда. Отменённые партии (`aborted`) не считаются.

Друзья:
- **Только аккаунты.** Гость получает `forbidden` на `/me/friends`, `/me/challenges`, `/me/privacy` и поиск. Профиль другого игрока (`GET /players/{id}`) гость открыть может: ссылка «добавь меня» должна показать, кто зовёт, и предложить регистрацию. Сам гость для других — `not_found`.
- **Поиск:** `q` — начало `username`, без учёта регистра, от 3 до 20 символов `[A-Za-z0-9_]`, `@` в начале допустим; до 10 результатов, точное совпадение первым. Себя и тех, кто меня заблокировал, в ответе нет.
- **Ссылка «добавь меня»:** `/player/{id}` — страница игрока, на ней кнопка «Добавить в друзья». Смена `username` ссылку не ломает.
- **`request`** — отправить заявку. Встречная заявка сразу делает игроков друзьями. Повтор и заявка другу ничего не меняют. Игрок закрыл заявки → `requests_closed` (ответить на его собственную заявку всё равно можно). Заявка самому себе или гостю → `not_found`; тому, кого я заблокировал, → `forbidden`.
- **`accept`/`decline`** — ответ на входящую заявку, **`cancel`** — отзыв своей; заявки нет → `no_request`. После отказа заявку можно отправить снова.
- **`remove`** убирает из друзей у обоих, **`unblock`** снимает блокировку; повтор ничего не меняет.
- **`block`** удаляет дружбу, заявки и вызов между игроками. Заблокированный не находит игрока поиском, на его профиль, заявку и вызов получает `not_found` и о блокировке не узнаёт. После `unblock` дружба не возвращается.
- **Пределы:** до 200 друзей и до 50 неотвеченных своих заявок → `friend_limit`. Частые заявки, поиски и вызовы → `too_many_requests`.
- **Статус «в сети»** (`Friend.online`) — у друга открыт сайт: есть подписка на личный канал (§4). Виден только друзьям. Закрытая вкладка гасит статус через 5 секунд, чтобы он не мигал при обновлении страницы.

Вызов друга на партию:
- **Создание:** только другу, иначе `not_friends`. Действует 5 минут (`expiresAt`), потом сервер его удаляет. Между двумя игроками — не больше одного вызова: если он уже есть, мой или встречный, → `challenge_exists`.
- **`accept`/`decline`** — только вызванный, **`cancel`** — только вызвавший, иначе `forbidden`. Вызова нет (истёк, отозван, на него ответили в другой вкладке) → `not_found`.
- **Согласие** создаёт партию как реванш: `online`, сразу `active`, `inviteCode: null`, `clockRunningSince: null`, «30 с на первый ход» белых от её `createdAt` (без лимита срока нет, §4). Дальше обычные правила онлайн-партии. `id` партии совпадает с `id` вызова; он приходит в ответе и вызвавшему в событии `challenge_closed`. Кто пропустил событие из-за обрыва, проверяет исчезнувший вызов через `GET /games/{id}`. Остальные вызовы, которые отправили эти два игрока, снимаются: в двух партиях сразу играть нельзя. На `decline` и `cancel` — `gameId: null`.
- Если вызвавший ушёл с сайта, партия всё равно создаётся; её отменит «30 с на первый ход» — без поражения. Партия без лимита ждёт его сколько угодно.
- Удаление из друзей и блокировка снимают вызов.

Рейтинговая игра:
- **Флаг режима:** одна настройка на сервере. `GET /config` доступен без токена; `rated: false` — веб режим не показывает, `POST /me/search` → HTTP 403 `rated_disabled`. Начатые партии доигрываются и считаются, даже если режим выключили.
- **Только аккаунт:** гость → `forbidden` на `/me/search`, веб вместо поиска предлагает войти или создать аккаунт.
- **Поиск:** `timeControl` — `3+2`, `5+0` или `10+0`, остальное → `invalid_params`. У каждого контроля своя очередь, рейтинг один. На игрока один поиск: повторный `POST` возвращает идущий без изменений, даже с другим контролем, поэтому вторая вкладка видит тот же. Чтобы сменить контроль, поиск сначала отменяют.
- **Окно поиска:** на сколько соперник может отличаться по рейтингу. Правило задаёт сервер (`app.rated.window`) и отдаёт в `AppConfig.searchWindow`: `min(max, start + floor(ждём / everyMs) × step)`, где «ждём» — серверное время минус `startedAt`. Шаг срабатывает ровно в `everyMs`; дойдя до `max`, окно больше не растёт, а поиск продолжается. Пару сводит окно того, кто ждёт дольше. Диапазон на экране веб считает по этому правилу и своих чисел не держит: поля нет — показывает поиск без диапазона. Примеры для сервера и веба — `fixtures/search-window.json`.
- **Соперник найден:** сервер создаёт партию (`online`, `rated: true`, сразу `active`, `inviteCode: null`, `clockRunningSince: null`, «30 с на первый ход» белых от `createdAt`), поиск исчезает, обоим уходит `match_found`. Белыми играет тот, кто реже играл белыми в рейтинговых партиях, при равенстве — случайно.
- **`gameId`** в `SearchState` — моя рейтинговая партия в `active`. Кто пропустил `match_found`, находит её через `GET /me/search`. Пока она идёт, `POST` нового поиска не начинает и возвращает её.
- **Отмена:** `DELETE` безопасен при повторе. Если соперник нашёлся раньше отмены, в ответе `gameId`: партия уже идёт.
- **Поиск снимается сам,** если у игрока нет подписки на личный канал (§4) дольше 15 с, началась другая его онлайн-партия или удалён аккаунт. Уходит `search_changed`.
- **Кто с кем:** игроки, между которыми есть блокировка, не встречаются. Соперником может быть ИИ-игрок клуба. В ответах API он не отличается от человека; игрока предупреждают условия использования и подпись на экране поиска.
- **Рейтинг** — Glicko-2 на сервере, один на все контроли. Меняется сразу после каждой рейтинговой партии, итог — в `Game.ratingChange` у обеих сторон. `PlayerInfo.rating` — текущий рейтинг, поэтому в старой партии «сколько было» берут из `ratingChange`. Партия в `aborted` рейтинг не меняет (`ratingChange: null`). Партии с другом, против ИИ и на одном экране рейтинг не меняют никогда.
- **Калибровка:** `ratingProvisional: true`, пока рейтинговых партий меньше 10. Точность и волатильность наружу не отдаются.
- **Отмены хода нет:** `POST /games/{id}/takeback` в рейтинговой партии → `forbidden`. Реванш рейтинговой партии тоже рейтинговый, правила те же; если режим уже выключен, `offer` и `accept` → `forbidden`.

Чужой профиль и приватность:
- **`GET /players/{id}`:** ник, аватар, `username`, рейтинг и счёт. Рейтинг виден всегда, приватность его не скрывает. Почта не отдаётся никому, кроме владельца.
- **`PrivacySettings.history`** — кто видит историю и счёт: все, друзья (по умолчанию) или никто. Кому нельзя: `stats: null`, а `GET /players/{id}/games` → `forbidden`. Сам игрок видит своё всегда.
- **`GET /players/{id}/games`:** фильтры, страницы и ошибки как у `GET /me/games`; `result` — глазами этого игрока. `inviteCode` в партиях всегда `null`. Ходы — в `pgn`; `GET /games/{id}` остаётся только для участников.
- **`PrivacySettings.friendRequests`** — кто может прислать заявку: все (по умолчанию) или никто.
- **`DELETE /me`:** удаляет аккаунт сразу и навсегда: почту, способы входа, ник, `username`, друзей, заявки, блокировки, вызовы, партии с ИИ, прогресс с журналом мозгов и настройки. Идущие онлайн-партии считаются сданными, законченные остаются у соперников, вместо игрока там «Удалённый игрок» (`isGuest: true`, профиля нет). Все токены аккаунта перестают действовать. Гость → `forbidden`.
- Прежние access-токены удалённого аккаунта сервер отклоняет сразу (`unauthorized`), не дожидаясь срока. Почта и `username` свободны для новой регистрации.

Детали аутентификации:
- **Гость → аккаунт:** `POST /auth/register` с заголовком `Authorization: Bearer <accessToken гостя>` превращает гостя в обычный аккаунт: тот же `profile.id`, партии сохраняются, старые refresh-токены гостя отзываются. Без заголовка создаётся новый аккаунт.
- **Валидация** (`invalid_params`): `email` — валидный адрес; `password` — 8–72 символа и не больше 72 байт в UTF-8 (предел bcrypt, кириллица занимает по два); `username` — `^[A-Za-z0-9_]{3,20}$`. `email` и `username` уникальны без учёта регистра.
- **Refresh-токен одноразовый:** каждый `POST /auth/refresh` возвращает новую пару, старый refresh-токен больше не принимается (`invalid_token`).
- **Вход через Google:** `idToken` — ID-токен Google Identity Services. Сервер проверяет подпись по ключам Google, `iss`, `aud` (наш client ID), срок и `email_verified`; любое несовпадение → `invalid_google_token`. Аккаунт ищется по `sub`, не по почте.
  - `sub` уже привязан → вход в этот аккаунт, `created: false`. Если запрос пришёл с токеном гостя, гость остаётся отдельным игроком, его онлайн-партии в аккаунт не переходят.
  - `sub` новый → `created: true`: с токеном гостя гость становится аккаунтом (как при регистрации), без него создаётся новый. `username` сервер выдаёт сам: `player_` и 8 символов `[0-9a-f]`; игрок может сменить его через `PATCH /me`.
  - `sub` новый, а почта занята аккаунтом с паролем → `email_taken`: почта при регистрации не подтверждается, поэтому автоматической привязки нет. Игрок входит по паролю и привязывает Google из профиля.
- **Привязка Google:** `POST /me/google` — только для аккаунта, гость → `forbidden`. Почта Google может отличаться от почты аккаунта, `Profile.email` не меняется. Повтор с тем же Google ничего не меняет; этот Google у другого игрока → `google_taken`; у аккаунта уже привязан другой → `google_already_linked`.
- **Google не настроен или недоступен:** на сервере нет client ID или не удалось получить ключи Google → HTTP 503 `google_unavailable`. Остальные способы входа работают.
- **Выход:** `POST /auth/logout` отзывает переданный refresh-токен (только это устройство), access-токен доживает свои 15 минут. Неизвестный токен → тоже 204.
- **Ограничение попыток:** слишком много неудачных входов, регистраций или новых гостей с одного адреса → HTTP 429 `too_many_requests` с заголовком `Retry-After` (секунды). Пороги — деталь сервера (`server/README.md`).
- **Сбой обновления токена на клиенте:** токены удаляются только при ответе `invalid_token`. Гость тогда начинает заново новым гостем, аккаунт — видит «Войдите снова» и сам в гостя не превращается. Обрыв сети и 5xx токены не трогают.
- Нет токена, он просрочен или неверен на защищённом эндпоинте → HTTP 401 `unauthorized`. Клиент делает `POST /auth/refresh` и повторяет запрос.
- Чужая партия отдаётся как `not_found` (её существование не раскрывается).

Профиль гостя:
- **Поля:** `displayName` — ник для UI: 1–16 символов после trim (считаются символы Unicode, не байты), любые буквы, цифры, пробелы и знаки, без управляющих символов; не уникальный. Сервер хранит его уже обрезанным. По умолчанию при `POST /auth/guest` — «Игрок #NNN», `NNN` — случайное число 100–999. `avatar` — номер монстра в альбоме, целое число 1–20, по умолчанию 1 (Рожок). Номера 1–3 значат то же, что и раньше: старые профили не меняются.
- **`PATCH /me`** меняет только переданные поля и возвращает `Profile`. Пустой ник после trim, длиннее 16 символов, `avatar` не целое число 1–20 или неизвестное поле → `invalid_params`. `username` меняет только аккаунт (гость → `forbidden`), правила — как при регистрации. Клиент вызывает `PATCH /me` сразу после входа гостем (переносит ник и аватар из `localStorage`) и при сохранении профиля.
- **Источник истины:** у гостя — `localStorage`, у аккаунта — сервер. После входа в существующий аккаунт клиент берёт ник и аватар из `Profile`, а не наоборот.
- `username` (`guest_…`) остаётся техническим и в UI не показывается. Фильтра мата в v1.0 нет. При регистрации гостя `displayName` и `avatar` переходят без изменений.
- Плашки игроков берут `displayName` и `avatar` из `PlayerInfo` (`Game.white`/`Game.black`, `InvitePreview.creator`). Сервер берёт их из текущего профиля, копии в партии нет. Все 20 аватаров альбома (`1..20`) принимаются сервером и видны соперникам.

### Прогресс игрока

Мозги, монстры, скины, награды и общие настройки. У аккаунта всё это на сервере, у гостя — только в браузере: гость копит мозги, получает награды, проверяет ходы и покупает скины локально. На все запросы этого раздела гость получает HTTP 403 `account_required`.

```ts
type LocalDate = string;           // 'YYYY-MM-DD', местная дата игрока
type SkinCategory = 'board' | 'pieces' | 'background';
type BoardSkinId = 'cyan' | 'classic' | 'magic' | 'factory' | 'stickers';
type PieceSkinId = 'fluffy' | 'workers' | 'aliens' | 'dragons' | 'album';
type BackgroundSkinId = 'light' | 'lab' | 'space' | 'castle' | 'album';
type SkinRef =
  | { category: 'board'; id: BoardSkinId }
  | { category: 'pieces'; id: PieceSkinId }
  | { category: 'background'; id: BackgroundSkinId };
interface EquippedSkins { board: BoardSkinId; pieces: PieceSkinId; background: BackgroundSkinId }
type AlbumStep = 5 | 10 | 15 | 20;         // сколько монстров нужно для награды
type BonusDay = 1 | 2 | 3 | 4 | 5 | 6 | 7;
type QuestId = 'win' | 'friend';
type PuzzleDifficulty = 'easy' | 'medium' | 'hard';

interface OwnedMonster { no: AvatarId; obtainedAt: ISODate; seen: boolean }  // seen — уже смотрели в альбоме
interface AlbumReward { step: AlbumStep; claimedAt: ISODate; seen: boolean } // seen — окно награды показано
interface DailyPuzzleState { difficulty: PuzzleDifficulty | null; hintUsed: boolean; solved: boolean }

interface PlayerProgress {
  revision: number;                // растёт с каждым изменением: ответ с меньшим номером клиент отбрасывает
  brains: number;
  monsters: OwnedMonster[];
  albumRewards: AlbumReward[];     // только полученные; ступень 20 даёт значок «Полный альбом»
  skins: { owned: SkinRef[]; equipped: EquippedSkins };
  dailyBonus: { day: BonusDay; claimedToday: boolean }; // day — какой день серии выдаст следующий подарок
  quests: { done: QuestId[]; claimed: QuestId[]; carried: number }; // за сегодня; carried — начислено за прошлые незабранные
  dailyPuzzle: DailyPuzzleState;   // за сегодня
  today: LocalDate;                // сегодня у игрока, по времени сервера
  nextDayAt: ISODate;              // ближайшая местная полночь
  timeZone: string;                // пояс IANA, по которому сервер считает день
  importAvailable: boolean;        // перенос прогресса гостя ещё не использован
}

type ProgressAction =
  | { type: 'claim_bonus' }
  | { type: 'claim_quest'; quest: QuestId }
  | { type: 'claim_album_reward'; step: AlbumStep }
  | { type: 'choose_puzzle'; difficulty: PuzzleDifficulty }
  | { type: 'use_puzzle_hint' }
  | { type: 'solve_puzzle' }
  | { type: 'buy_skin'; skin: SkinRef; price: number }
  | { type: 'equip_skin'; skin: SkinRef }
  | { type: 'buy_monster'; price: number }
  | { type: 'pay_check'; gameId: UUID; ply: number; fenBefore: FEN; uci: UCI; classification: MoveClass; price: number }
  | { type: 'brilliant_move'; gameId: UUID }
  | { type: 'mark_seen'; monsters: AvatarId[]; albumRewards: AlbumStep[] };
interface ProgressActionRequest { opId: UUID; action: ProgressAction }
interface ProgressActionResult {
  progress: PlayerProgress;
  brains: number;                  // на сколько действие изменило баланс: награда больше нуля, трата меньше
  monster: AvatarId | null;        // монстр, которого открыло действие
}
interface MoveCheck { gameId: UUID; ply: number; fenBefore: FEN; uci: UCI; classification: MoveClass; price: number; createdAt: ISODate }

type BrainReason =                 // журнал мозгов на сервере, наружу не отдаётся
  | 'start' | 'guest_import' | 'daily_bonus' | 'quest' | 'daily_puzzle' | 'album_reward'
  | 'skin' | 'monster' | 'move_check' | 'purchase';

interface AccountSettings {        // настройки игры, кроме звука
  showMoves: boolean;              // по умолчанию true
  autoQueen: boolean;              // false
  premoves: boolean;               // true
  notation: NotationStyle;         // 'figurine'
  showCoords: boolean;             // true
  pieceSet: PieceSetId;            // 'master-hall'
}
type NotationStyle = 'figurine' | 'ru';
type PieceSetId = 'master-hall' | 'cburnett';
```

**Состояние**
- **Первое обращение** к прогрессу аккаунта создаёт его: 50 мозгов (`start`), Рожок (№1), бесплатные скины и монстры за уже сохранённые партии. Так же для аккаунтов, созданных раньше.
- **Баланс** не бывает меньше нуля и всегда равен сумме журнала. Действия одного игрока сервер выполняет по одному, проверка и списание — в одной транзакции.
- **Аватар** монстра не открывает: `PATCH /me` альбом не меняет.
- **`GET /me/checks`** — оплаченные проверки хода в этой партии, по порядку оплаты. По их числу клиент показывает цену следующей.
- `purchase` оставлено для настоящих платежей. Тестовых наборов мозгов у аккаунта нет.

**День для наград**
- Новый день начинается в местную полночь игрока, время берётся с сервера. Часы устройства ни на что не влияют.
- Пояс (`Europe/Minsk`) клиент передаёт в `timeZone`. Первый сервер запоминает сразу, следующий — если с прошлой смены прошло 24 часа, иначе день считается по прежнему, он и стоит в `PlayerProgress.timeZone`. Параметра нет или пояс незнаком — остаётся прежний, а если его не было, `UTC`.
- `today` после смены пояса никогда не идёт назад: полученное сегодня второй раз не выдаётся.
- При смене дня сервер сам начисляет награды за выполненные, но не забранные ежедневные задачи (`quests.carried`), по одному разу.

**Действия** (`POST /me/progress/actions`)
- **Повтор безопасен.** `opId` придумывает клиент, один на нажатие, и повторяет его при обрыве связи. Сервер помнит его не меньше 30 дней и на повтор отвечает прежними `brains` и `monster` с текущим `progress`, ничего не меняя. Тот же `opId` с другим действием → `invalid_params`.
- **Одна награда на событие.** Другая вкладка с новым `opId` → `already_claimed`.
- **Цены, суммы и монстра определяет сервер.** `price` — цена, которую видел игрок; у сервера другая → `price_changed`. При любой ошибке ничего не списано и не выдано.
- Ошибки `already_claimed`, `not_available`, `not_enough_brains`, `price_changed`, `already_imported` и `import_changed` — HTTP 409.

| Действие | Что делает | Ошибки |
|---|---|---|
| `claim_bonus` | подарок текущего дня серии, следующий день +1, после 7 снова 1. Пропущенный день серию не сбрасывает | сегодня уже получен → `already_claimed` |
| `claim_quest` | награда за выполненную сегодня задачу | не выполнена → `not_available`; уже забрана → `already_claimed` |
| `claim_album_reward` | награда за ступень альбома | монстров меньше → `not_available`; уже получена → `already_claimed` |
| `choose_puzzle` | выбор задачи дня, один на день; повтор той же сложности ничего не меняет | выбрана другая → `already_claimed` |
| `use_puzzle_hint` | единственная подсказка дня | задача не выбрана или решена → `not_available`; подсказка взята → `already_claimed` |
| `solve_puzzle` | награда за выбранную сегодня задачу | не выбрана → `not_available`; уже решена → `already_claimed` |
| `buy_skin` | покупает и надевает | уже есть → `already_claimed`; награда альбома → `not_available`; `not_enough_brains`; `price_changed` |
| `equip_skin` | надевает свой скин | скина нет → `not_available` |
| `buy_monster` | случайный ненайденный секретный монстр, шансы равны | все найдены → `not_available`; `not_enough_brains`; `price_changed` |
| `pay_check` | списывает цену удачной проверки. `ply` — с 1. Тот же ход из той же позиции в этой партии второй раз не оплачивается | `not_enough_brains`; `price_changed` |
| `brilliant_move` | Огонёк (№18), см. «Победы над ИИ». Уже есть — `monster: null` | партия не сохранена в аккаунте → `not_found`; это не победа над ИИ → `not_available` |
| `mark_seen` | отмечает монстров и окна наград просмотренными; чего нет, пропускает | — |

Неизвестный номер, скин, ступень или тип действия → `invalid_params`.

**Каталог и цены** (`packages/contract/src/progress.ts`)

| Что | Мозги |
|---|---|
| Доски | `cyan` 0, `classic` 50, `magic` 100, `factory` 200, `stickers` — за 10 монстров |
| Фигуры | `fluffy` 0, `workers` 100, `aliens` 200, `dragons` 300, `album` — за 20 монстров |
| Фоны | `light` 0, `lab` 75, `space` 150, `castle` 350, `album` — за 15 монстров |
| Случайный монстр | 100 |
| Проверка хода в партии | 0, 1, 3, 5, 7, дальше 10 |
| Подарок дня, 1–7 | +5, +5, +10, +10, +15, +20, +40 и секретный монстр |
| Задачи `win` и `friend` | +5 и +5 |
| Задача дня | `easy` +5, `medium` +10, `hard` +20 и секретный монстр |
| 5 монстров в альбоме | +50 |

Секретные монстры: 2, 3, 9, 11, 12, 13, 14, 15, 16, 17, 19, 20. Все уже найдены — награда приходит без монстра.

**За что засчитываются партии**
- Сервер смотрит на сохранённые законченные партии, отдельного запроса нет. Новых монстров клиент узнаёт по `progress_changed` и `seen: false`.
- Онлайн, от 2 полуходов: победа закрывает задачу `win`, любая партия не на рейтинг — задачу `friend` и открывает Ушастика (№10).
- Задача засчитывается дню, в который партия закончилась, и только если этот день ещё идёт.
- Решение задачи дня и оценку проверенного хода сервер принимает со слов браузера: и задачи с ответами, и движок живут там. Подделка даёт не больше одной награды в день.

**Победы над ИИ**

> Q4, ждёт подтверждения Бориса. Правило живёт только в этом пункте, действии `brilliant_move` и константах `AI_LEVEL_MONSTERS`, `BRILLIANT_MONSTER`. Если ответ «нет», убираем их; остальной контракт не меняется.

- Победа засчитывается, когда `PUT /games/{id}` принял партию: ходы допустимы, итог совпал с позицией (§3, «История и статистика»). Играл ли на самом деле ИИ, сервер не знает. На рейтинг и онлайн-счёт такие партии не влияют.
- Победа над уровнем 1–5 открывает монстра 4–8. От 2 полуходов она закрывает и задачу `win`.
- Огонёк (№18) выдаётся за «Блестящий» ход в сохранённой победе. Оценку сервер принимает из браузера (`brilliant_move`) и не пересчитывает.

### Перенос прогресса гостя

```ts
interface GuestProgress {          // прогресс из браузера как есть, считает сервер
  brains: {
    balance: number;
    startBalance: 50 | 100 | null; // с какой суммы начал гость; null — неизвестно
    testGranted: number;           // сколько за всё время выдал тестовый магазин
    testUnknown: boolean;          // тестовые мозги могли выдаваться и до учёта
  };
  monsters: AvatarId[];
  albumRewards: AlbumStep[];       // полученные ступени
  skins: { owned: SkinRef[]; equipped: EquippedSkins };
  dailyBonus: { day: BonusDay; lastClaimDate: LocalDate | null };
  quests: { date: LocalDate | null; done: QuestId[]; claimed: QuestId[] };
  dailyPuzzle: DailyPuzzleState & { date: LocalDate | null };
}
type ImportStatus = 'ready' | 'empty' | 'used'; // есть что перенести, нечего, перенос уже был
interface GuestImport {
  status: ImportStatus;
  monsters: AvatarId[];            // которых в аккаунте ещё нет
  skins: SkinRef[];                // которых в аккаунте ещё нет
  brains: number;                  // сколько мозгов гостя переносится
  balanceAfter: number;            // баланс аккаунта после переноса
  bonusDay: BonusDay;              // день серии подарка после переноса
}
interface GuestImportRequest { opId: UUID; guest: GuestProgress; expectedBrains: number }
interface GuestImportResult { import: GuestImport; progress: PlayerProgress }
```

- **Порядок:** после входа, если `importAvailable` и в браузере есть прогресс, клиент просит предрасчёт (`preview`, ничего не меняет), показывает точные числа с предупреждением «один раз на аккаунт» и после согласия отправляет перенос. Прогресс гостя стирается из браузера только после ответа сервера.
- **Один раз на аккаунт за всё время.** Повтор с тем же `opId` возвращает прежний итог и текущий прогресс, ничего не добавляя; этот `opId` сервер помнит, пока жив аккаунт. Другой `opId` → `already_imported`, предрасчёт отвечает `used` с нулями.
- **Нечего переносить** → `empty`: ничего не меняется, попытка не тратится, окна нет. Это когда новых монстров и скинов нет, серия не длиннее, а баланс не вырастет.
- **Сумма та, что видел игрок:** `expectedBrains` — `brains` из предрасчёта. Если она изменилась → `import_changed`, клиент показывает новый предрасчёт.
- **Новый аккаунт** — в журнале мозгов нет ничего, кроме `start`. Остаток гостя заменяет старт, а не прибавляется к нему. Любой другой аккаунт — существующий, к его балансу перенос прибавляется.

| Мозги гостя | В новый аккаунт | В существующий |
|---|---|---|
| Старт известен, `testUnknown: false` | `balance − testGranted`, от 0 до 1000 | `balance − testGranted − startBalance`, от 0 до 1000 |
| `startBalance: null` или `testUnknown: true` | `balance − testGranted`, от 0 до 100 | 0 |

- **Монстры и скины** объединяются. Проверяются только по каталогу: неизвестный номер или скин → `invalid_params`, не переносится ничего.
- **Тестовые мозги:** при `testGranted > 0` скины с ценой не переносятся. Бесплатные, награды альбома и монстры переносятся. При `testGranted: 0` переносятся все, в том числе купленные до учёта (`testUnknown`).
- **Награды альбома:** ступени гостя считаются полученными, второй раз их не выдают. Новые ступени, которых достиг общий альбом, игрок забирает как обычно, в сумму переноса они не входят.
- **Подарок дня:** берётся больший день серии, а дата последнего подарка — более поздняя из двух, но не позже сегодняшней.
- **Сегодняшние задачи:** если дата гостя — сегодня, выполненное и забранное объединяются. Задача дня аккаунта остаётся, если уже выбрана; решённая гостем считается решённой. Другие даты пропускаются.
- **Надетые скины** гостя получает только новый аккаунт, если эти скины перенеслись.
- **Партии с ИИ** в этот перенос не входят: они всегда уходят через `PUT /games/{id}` и открывают монстров по обычным правилам, даже когда перенос уже использован. Незаконченная партия остаётся на устройстве.
- **После выхода и удаления аккаунта** прогресс в браузере начинается заново.
- Примеры для сервера и веба — `fixtures/guest-import.json`, эталонный расчёт — `previewGuestImport` в `packages/contract`.

### Настройки игры

- `settings: null` — в аккаунте их ещё не сохраняли: клиент отправляет настройки устройства целиком. Дальше главный — сервер.
- `PATCH` меняет только переданные поля, остальные берёт из сохранённых или по умолчанию. Неизвестное поле, в том числе `sound`, → `invalid_params`: звук свой на каждом устройстве.

### Формат ошибки

Формат ошибки (HTTP 4xx): `{ error: { code: string; message: string } }`. Сервер публикует OpenAPI на `/v3/api-docs`.

## 4. WebSocket (онлайн-игра)

Endpoint `/ws` (STOMP поверх WebSocket), токен в заголовке `Authorization` при `CONNECT`.

- Подписка: `/topic/games/{gameId}` — события партии. Подписаться может только участник партии, иначе STOMP `ERROR`. Подписка на партию в `finished` разрешена: на экране итогов и разбора клиент держит её ради `presence` и событий реванша.
- Ходы отправляются через REST (`POST /games/{id}/moves`), не через сокет: проще ретраи и ошибки.
- Сигнал активности: клиент шлёт STOMP `SEND /app/games/{gameId}/activity` с телом `{ active: boolean }` (см. «Присутствие»). Слать может только участник партии, остальное сервер игнорирует.

- Личный канал: `/topic/players/{playerId}`. Подписаться может только сам игрок и только с аккаунтом, иначе STOMP `ERROR`. Клиент держит эту подписку на всём сайте, см. «Личный канал».

События партии (каждое несёт `serverNow` — серверное время отправки):

```ts
type GameEvent = (
  | { type: 'move'; move: Move; game: Pick<Game, 'currentFen' | 'status' | 'result' | 'endReason' | 'clock' | 'clockRunningSince' | 'ratingChange'> }
  | { type: 'joined'; game: Game }
  | { type: 'draw_offer'; by: Color }
  | { type: 'draw_declined'; by: Color }
  | { type: 'takeback_offer'; by: Color }
  | { type: 'takeback_cancelled'; by: Color }
  | { type: 'takeback_declined'; by: Color }
  | { type: 'takeback'; by: Color; game: Game; moves: Move[] }
  | { type: 'game_over'; game: Game }
  | { type: 'presence'; status: { w: PresenceStatus; b: PresenceStatus } }
  | { type: 'rematch_offer'; by: Color }
  | { type: 'rematch_cancelled'; by: Color }
  | { type: 'rematch_declined'; by: Color }
  | { type: 'rematch'; gameId: UUID }
  | { type: 'reaction'; by: Color; code: ReactionId }
) & { serverNow: ISODate };

interface ActivityMessage { active: boolean } // SEND /app/games/{gameId}/activity
interface ReactionMessage { code: ReactionId } // SEND /app/games/{gameId}/reaction
```

`draw_declined.by` — цвет отклонившего.

События отмены хода идут в топик активной нерейтинговой партии: `takeback_offer` (`by` — просивший), `takeback_cancelled` (`by` — отозвавший просивший), `takeback_declined` (`by` — отклонивший соперник), `takeback` (`by` — просивший, `game` и `moves` — актуальное состояние партии после отката).

События реванша идут в топик старой (законченной) партии; `by` — цвет в ней. `rematch_offer` — предложение, `rematch_cancelled` — предложивший отозвал, `rematch_declined` — соперник отказал (окончательно). `rematch.gameId` — новая партия: оба клиента сами переходят на `/play/{gameId}` (подписка на её топик, потом `GET /games/{gameId}`). Событие `joined` для партии-реванша не отправляется: она создаётся сразу `active`.

### Эмоции

Игрок шлёт STOMP `SEND /app/games/{gameId}/reaction` с телом `{ code: ReactionId }`, сервер рассылает событие `reaction` обоим игрокам, в том числе отправителю. `by` — цвет отправителя. Эмоции нигде не хранятся: пропущенная при обрыве не повторяется.

| Код | По-русски | По-английски | Когда |
|---|---|---|---|
| `gl` | Удачи! | Good luck! | начало партии |
| `wow` | Вау! | Wow! | сильный ход соперника |
| `oops` | Упс! | Oops! | своя ошибка |

- «Когда» — смысл фразы, сервер момент не проверяет. ИИ-игроки шлют те же три кода.
- Сервер молча игнорирует неизвестный код, чужую партию и эмоцию раньше чем через 2,5 с после прошлой от того же игрока.
- Клиент молча пропускает событие с незнакомым кодом: сервер может обновиться раньше.
- «Скрыть до конца партии» живёт только на устройстве: на сервер ничего не уходит, соперник не узнаёт.

### Часы (online)

- **Источник истины — сервер.** Время истекает по серверному таймеру, клиент только рисует. Тиков по сокету нет.
- **Синхронизация.** `Game.clock` — остаток обеих сторон в мс на момент `clockRunningSince`. Если `clockRunningSince !== null`, идут часы стороны, чей ход (по `currentFen`): её остаток сейчас = `clock[side] − (now − clockRunningSince)`. Клиент берёт `now` с поправкой на сдвиг: `offset = serverNow − Date.now()` по последнему ответу (`X-Server-Now`) или событию (`serverNow`), поэтому оба игрока видят одно и то же время. Поправки на пинг в v1.0 нет.
- **Старт.** При `joined` `clock = { w: initial, b: initial }`, `clockRunningSince: null`. Часы стороны не идут до её первого хода: после хода белых `clockRunningSince` остаётся `null`, после первого хода чёрных пошли часы белых. С этого момента после каждого хода часы переключаются на соперника.
- **Ход.** Сервер вычитает затраченное время из часов сходившего, прибавляет `incrementSec`, записывает результат в `Move.clockMs` и в `clock`, ставит `clockRunningSince` = время хода. Событие `move` несёт новые `clock` и `clockRunningSince`.
- **30 с на первый ход.** Если сторона не сделала свой первый ход за 30 с (белые — от `joined`, чёрные — от первого хода белых), партия → `aborted`, `result: '*'`, `endReason: null`, событие `game_over`. Действует в партиях с часами, в том числе рейтинговых; в партиях без лимита срока на первый ход нет.
- **Флаг.** Остаток дошёл до 0 → `finished`, `endReason: 'timeout'`, победа соперника. Если у соперника недостаточно материала, чтобы поставить мат любой последовательностью ходов (только король; король и слон; король и конь), — ничья `1/2-1/2`, `endReason: 'timeout'`. Часы останавливаются (`clockRunningSince: null`, у проигравшего `0`), событие `game_over`.
- **Ход «в последний момент».** Ход, пришедший после истечения часов по серверному времени, отклоняется с `game_over`.
- **Обрыв связи часы не останавливает.** Конец партии (по любой причине) часы останавливает: `clockRunningSince: null`.
- **Без лимита** (`timeControl: null`, бывает только в партии с другом: по ссылке, по вызову, реванш): `clock: null`, `clockRunningSince: null`, `Move.clockMs: null`. Времени нет ни на первый ход, ни на остальные: по времени такая партия не заканчивается и не отменяется, ни `timeout`, ни `aborted` после входа соперника не бывает.
- **«Нет лимита» и «время вышло» — разное.** `clock: null` — времени никто не считает, отсчёта на экране нет. Вышедшее время — это `clock[side] = 0` вместе с `status: 'finished'` и `endReason: 'timeout'`. Есть ли срок первого хода, клиент узнаёт по `timeControl`, а не по `clock`. Срок приглашения (24 ч в `waiting`, §3) от лимита не зависит.

### Личный канал

```ts
type PlayerEvent = (
  | { type: 'friends_changed' }
  | { type: 'friend_online'; playerId: UUID; online: boolean }
  | { type: 'challenge_closed'; challengeId: UUID; playerId: UUID; reason: ChallengeCloseReason; gameId: UUID | null }
  | { type: 'search_changed' }
  | { type: 'match_found'; gameId: UUID }
  | { type: 'progress_changed' }
  | { type: 'settings_changed' }
) & { serverNow: ISODate };
type ChallengeCloseReason = 'accepted' | 'declined' | 'cancelled' | 'expired';
```

- **`friends_changed`** — изменились друзья, заявки, блокировки или вызовы. Содержимого нет: клиент перечитывает `GET /me/friends`. Поэтому пропущенное или пришедшее дважды событие ничего не портит, а ответ в одной вкладке убирает уведомление в остальных.
- **`friend_online`** — друг зашёл на сайт или ушёл.
- **`challenge_closed`** уходит обоим, `playerId` — второй игрок. `gameId` есть только у `accepted`. `cancelled` приходит и тогда, когда вызов сняли удаление из друзей, блокировка или другая начавшаяся партия.
- **`search_changed`** — поиск соперника начат или снят, в том числе в другой вкладке. Клиент перечитывает `GET /me/search`.
- **`match_found`** — соперник найден: клиент, который показывает поиск, переходит на `/play/{gameId}`.
- **`progress_changed`**, **`settings_changed`** — изменился прогресс или общие настройки, в том числе в другой вкладке. Клиент перечитывает `GET /me/progress` или `GET /me/settings`.
- **После каждого (пере)подключения:** подписка, потом `GET /me/friends`, `GET /me/progress` и `GET /me/settings`, а на экране поиска ещё и `GET /me/search`.

### Присутствие и реконнект

- **Возврат после обновления вкладки или обрыва.** Гость остаётся тем же игроком: токены хранятся в `localStorage`. Клиент переподключается к `/ws`, заново подписывается на `/topic/games/{id}`, затем делает `GET /games/{id}` и сверяет `ply` (число ходов) со своим: события, пропущенные за время обрыва, не повторяются. Порядок «подписка, потом `GET`» гарантирует, что ход между ними не потеряется (дубликат хода клиент отбрасывает по `ply`).
- **Статус игрока** (`PresenceStatus`): `online` — есть подписка на топик партии и была активность за последние 60 с; `idle` — подписка есть, но 60 с не было активности или последний сигнал был `{ active: false }`; `offline` — нет ни одной подписки на топик партии.
- **Активность.** Клиент шлёт `{ active: true }` при движении мыши, нажатии клавиш или возврате на вкладку — не чаще раза в 15 с; `{ active: false }` — сразу при скрытии вкладки. Новая подписка считается активностью.
- **Событие `presence`** несёт статусы обоих цветов и уходит при каждом изменении любого из них (подписка, отписка/разрыв, сигнал активности, истечение 60 с), а также сразу после каждой новой подписки.
- **После конца партии** `presence` продолжает ходить, пока есть подписки. На экране итогов при `offline` соперника UI показывает «Соперник ушёл» и делает «Реванш» неактивной, пока он не вернётся.
- **Статус влияет только на UI:** плашка соперника и баннер «Соперник переподключается…» при `offline`. Никаких «забрать победу» и автопоражений: партию заканчивают только правила, часы, сдача и ничья. Партия без лимита ждёт сколько угодно, выйти можно через «Сдаться».

## 5. Интерфейс `packages/chess-core` (владелец — Frontend, изменения через Lord)

```ts
// Правила
createGame(fen?: FEN): ChessGame;   // обёртка над chess.js
interface ChessGame {
  fen(): FEN; pgn(): string; turn(): Color;
  legalMoves(square?: string): { from: string; to: string; san: SAN; uci: UCI; promotion?: 'q'|'r'|'b'|'n' }[];
  move(uci: UCI): Move | null;      // null если нелегальный
  undo(): void;
  status(): { over: boolean; result: GameResult; reason: EndReason | null; inCheck: boolean };
}

// Движок (Web Worker со Stockfish WASM)
createEngine(options?: EngineOptions): Engine;
interface EngineOptions {
  workerUrl?: string;                                 // URL скрипта движка, по умолчанию DEFAULT_ENGINE_URL
  transport?: EngineTransport | (() => EngineTransport); // свой канал UCI (тесты, Node)
  random?: () => number;                              // источник случайности для «зевков» младших уровней
}
interface Engine {
  bestMove(fen: FEN, level: AiLevel, signal?: AbortSignal): Promise<UCI>;
  evaluate(fen: FEN, opts: { depth: number; multiPv?: number; signal?: AbortSignal }): Promise<{ eval: Eval; lines: UCI[][] }>;
  dispose(): void;
}
// Мат на доске → eval { type: 'mate', value: 0 }, пат → { type: 'cp', value: 0 }, lines: [].
// Отмена через signal отклоняет промис с signal.reason (по умолчанию AbortError).
// ENGINE_NAME = 'stockfish-19-lite-wasm' — значение Analysis.engine.

// Разбор партии
analyzeGame(pgn: string, opts: AnalyzeOptions): Promise<Analysis>;
interface AnalyzeOptions {
  depth: number;
  multiPv?: number;         // число линий движка, по умолчанию 2 (для great и miss)
  onProgress?: (ply: number, total: number) => void;
  engine?: Engine;          // чужой движок; без него — свой createEngine() и dispose() в конце
  signal?: AbortSignal;     // отмена: промис отклоняется с signal.reason
  gameId?: UUID;            // в Analysis.gameId; по умолчанию ''
}
classifyMove(evalBefore: Eval, evalAfter: Eval, color: Color, ctx?: MoveContext): MoveClass;
interface MoveContext {
  isBest?: boolean;         // ход совпал с лучшим ходом движка
  isSacrifice?: boolean;    // реальная жертва (правило «Блестящего», chess-core README)
  onlyMove?: boolean;       // единственный легальный ход (legacy-синоним legalMoveCount === 1)
  secondBestEp?: number;    // EP (0..1) второй линии движка (для great)
  prevOpponentLoss?: number;// потеря EP последнего хода соперника (для miss)
  isBook?: boolean;         // позиция после хода есть в дебютной базе ECO и все ходы до неё — book
  legalMoveCount?: number;  // число легальных ходов (1 → forced)
  isRecapture?: boolean;    // обратное взятие на клетке предыдущего взятия (запрещает great)
}
// Без ctx максимум — 'excellent'. 'forced'/'book'/'brilliant'/'great'/'best'/'miss' требуют ctx.

// Итоги для Game Review и карточки (считаются на клиенте из Analysis + PGN, детерминированно)
// 11 записей (по одной на каждый MoveClass, без склейки).
MOVE_BADGE: Record<MoveClass, { mark: string; label: string; rate: MoveRate }>;
type MoveRate = 'brilliant' | 'great' | 'good' | 'mistake' | 'blunder'; // переходные токены --rate-* (→ --color-class-* в CHE-97)
TITLES: Record<TitleId, string>;     // фановые титулы, русские названия
summarizeGame(analysis: Analysis, pgn: string): Record<Color, SideSummary>;
evalCurve(analysis: Analysis): number[];          // win% белых: старт + после каждого полухода
keyMoments(analysis: Analysis): KeyMoment[];
```

### Детерминизм разбора

Онлайн-партию каждый игрок разбирает у себя: сервер разбор не хранит и не передаёт (`PUT/GET /games/{id}/analysis` зарезервированы, §3). Чтобы оба увидели одинаковые классы, точность и итоги, `analyzeGame` детерминирован: одинаковые PGN и `depth` дают одинаковый `Analysis` (кроме `createdAt` и `gameId`) в любом браузере.
- Поиск только по глубине (`go depth N`), без предела по времени и узлам. Глубину Game Review задаёт `chess-core` (одна константа для всех клиентов).
- Движок в фиксированной конфигурации: `Threads = 1`, фиксированный `Hash`, `MultiPV` как в запросе.
- Перед разбором партии — `ucinewgame` (чистая хеш-таблица), позиции разбираются по порядку от начальной. Чужой `engine` из `AnalyzeOptions` тоже сбрасывается `ucinewgame`.
- `summarizeGame`, `evalCurve`, `keyMoments` — чистые функции от `Analysis` + PGN.

Общие у игроков только цифры и реванш: экран итогов и разбор у каждого свои, навигация по ходам не синхронизируется.

`MoveRate`, `SideSummary`, `KeyMoment`, `TitleId` и формулы (win%, пороги, точность, «Блестящий», условия титулов) — в `packages/chess-core/README.md` §«Анализ»; это детали chess-core, контракт фиксирует только имена и смысл. Сервер хранит `Analysis` как есть и классы не пересчитывает.

Уровни ИИ: `AiLevel` 1–5 маппится на Stockfish `Skill Level` и предел глубины/времени (срабатывает тот, что раньше). Имена уровней — часть контракта (UX/UI §3.1), параметры — стартовые: Frontend подстраивает их по тесту силы, сохраняя порядок (каждый следующий уровень не слабее предыдущего) и требование «Ученик проигрывает новичку». Рабочая таблица — `AI_LEVEL_PARAMS` и `packages/chess-core/README.md`.

| `AiLevel` | Имя | Skill Level | Глубина | Время, мс | Случайный ход |
|---|---|---|---|---|---|
| 1 | Пупсик | 0 | 1 | 50 | 60% |
| 2 | Знайка | 3 | 3 | 120 | 10% |
| 3 | Хитрец | 8 | 6 | 300 | — |
| 4 | Профессор | 14 | 10 | 700 | — |
| 5 | Мегамозг | 20 | 18 | 1200 | — |

Часы Pass & Play живут на клиенте (стор `apps/web`, при необходимости помощник в `chess-core`); интерфейс `chess-core` для них не меняется.

## 6. 2D-ассеты (владелец — UX/UI, потребитель — Frontend)

После отказа от 3D (CHE-38) все игровые и UI-ассеты — 2D, лежат в `apps/web/public/assets/` (решение 20.12.2026).

- **Фигуры:** `assets/theme/pieces/<set>/{w,b}{K,Q,R,B,N,P}.{svg|webp}` (для встроенного резервного набора `cburnett` допустим существующий путь `assets/pieces/cburnett/{w,b}{K,Q,R,B,N,P}.svg`).
  - Набор `master-hall` («Зал Мастера», по умолчанию): 12 файлов WebP `256×256` с прозрачным фоном (растр сохраняет объём и блики 2.5D), единая базовая линия и масштаб.
  - Набор `cburnett` («Классические фигуры», второй набор в настройках): 12 файлов SVG.
  - Код берёт расширение (`.webp` или `.svg`) из описания набора (`PieceSet`), без обёртки WebP в SVG.
- **Текстуры темы** (дерево стола, светлая/тёмная клетки): бесшовные WebP до `1024×1024` (фон стола до `2048×2048`), путь `assets/theme/textures/`.
- **Рамки, углы и плашки** (каменная рамка доски, латунные углы, деревянная плашка, разделитель): WebP на прозрачном фоне для 9-slice, путь `assets/theme/frames/`.
- **Портреты ИИ и аватарки гостей:** WebP `256×256` с одинаковым внешним диаметром (рамка входит в картинку), путь `assets/theme/portraits/` (`ai-1`…`ai-5`, `guest-knight`, `guest-mage`, `guest-ranger`).
- **Бейджи классов ходов:** 11 векторных SVG (читаются на `16 px`), путь `assets/theme/badges/`.
- **Бюджет темы:** общий вес всех ассетов темы ≤ 1.5 МБ; лицензии и источники фиксируются в `apps/web/public/assets/LICENSES.md`.
