# Контракт (черновик v0.4)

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
type AiLevel = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
```

## 2. Модели данных (PostgreSQL, JSON-представление в API)

```ts
interface Profile {
  id: UUID;
  username: string;
  isGuest: boolean;
  avatarUrl: string | null;
  rating: number;           // по умолчанию 1200
  createdAt: ISODate;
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
  createdAt: ISODate;
  updatedAt: ISODate;
}

interface PlayerInfo {
  id: UUID;
  username: string;
  rating: number;
  isGuest: boolean;
}

interface Move {
  gameId: UUID;
  ply: number;              // 1, 2, 3... (полуход)
  san: SAN;
  uci: UCI;
  fenAfter: FEN;
  clockMs: number | null;   // остаток времени у сходившего
  createdAt: ISODate;
}

interface Analysis {
  gameId: UUID;
  engine: string;           // 'stockfish-17-wasm'
  depth: number;
  moves: MoveAnalysis[];
  accuracy: { w: number; b: number }; // 0..100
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
type MoveClass = 'best' | 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'blunder' | 'book';
```

Таблицы: `users`, `games`, `moves`, `analyses`. Доступ: партию читают только её участники; ходы онлайн-партии пишет только сервер после проверки. Для `vs_ai` и `local` клиент сохраняет партию целиком (`PUT /games/:id`).

## 3. REST API (Spring Boot)

Базовый путь `/api/v1`. Аутентификация: `Authorization: Bearer <accessToken>` (JWT, 15 мин) + refresh-токен (30 дней). Гость получает токен через `POST /auth/guest` и позже может превратить аккаунт в обычный.

| Метод и путь | Вход | Выход | Ошибки |
|---|---|---|---|
| `POST /auth/guest` | — | `AuthTokens` | |
| `POST /auth/register` | `{ email, password, username }` | `AuthTokens` | `email_taken`, `username_taken`, `invalid_params` |
| `POST /auth/login` | `{ email, password }` | `AuthTokens` | `invalid_credentials` |
| `POST /auth/refresh` | `{ refreshToken }` | `AuthTokens` | `invalid_token` |
| `GET  /me` | — | `Profile` | |
| `POST /games` | `{ mode, aiLevel?, timeControl?, color?: Color \| 'random' }` | `Game` | `invalid_params` |
| `GET  /games/{id}/invite?code` | — | `InvitePreview` | `not_found` |
| `POST /games/{id}/join` | `{ inviteCode }` | `Game` | `not_found`, `already_full` |
| `POST /games/{id}/abort` | — | `Game` | `forbidden` |
| `POST /games/{id}/moves` | `{ uci, ply }` | `{ game: Game, move: Move }` | `not_your_turn`, `illegal_move`, `stale_ply`, `game_over` |
| `POST /games/{id}/resign` | — | `Game` | `game_over` |
| `POST /games/{id}/draw` | `{ action: 'offer' \| 'accept' \| 'decline' }` | `Game` | `no_offer`, `game_over` |
| `PUT  /games/{id}` | `{ pgn, result, endReason }` (только `vs_ai`/`local`) | `Game` | `forbidden`, `invalid_pgn` |
| `GET  /games/{id}` | — | `{ game: Game, moves: Move[] }` | `not_found` |
| `GET  /me/games?limit&cursor` | — | `{ items: Game[], nextCursor: string \| null }` | |
| `PUT  /games/{id}/analysis` | `Analysis` | `Analysis` | `not_found` |
| `GET  /games/{id}/analysis` | — | `Analysis` | `not_found` |

```ts
interface AuthTokens { accessToken: string; refreshToken: string; profile: Profile }
interface InvitePreview {
  gameId: UUID;
  status: GameStatus;
  creator: PlayerInfo;
  creatorColor: Color;
  timeControl: TimeControl | null;
}
```

Детали онлайн-партий:
- **Создание:** `POST /games { mode: 'online', color }` → `status: 'waiting'`, создатель занимает выбранный цвет (`random` — случайный, по умолчанию), `inviteCode` — 8 символов `[a-z0-9]`. Ссылка-приглашение веба: `/play/{id}?code={inviteCode}`.
- **Превью:** `GET /games/{id}/invite?code=...` доступен любому вошедшему (в т.ч. гостю) с верным кодом, даже если он не участник. Неверный код → `not_found`.
- **Вход:** `POST /games/{id}/join` занимает свободный цвет и переводит партию в `active`. Повторный вызов участником возвращает партию без изменений. Занято или партия не `waiting` → `already_full`.
- **Отмена:** `POST /games/{id}/abort` — только создатель и только в `waiting`, иначе `forbidden`. Партия → `aborted`, в топик уходит `game_over`.
- **Ход:** `ply` — номер полухода, который делает игрок (первый ход белых — 1). Не совпал с ожидаемым → `stale_ply`. Нелегальный ход, в том числе превращение без фигуры (`e7e8`) → `illegal_move`. Конец партии (мат, пат, недостаток материала, троекратное повторение, 50 ходов) сервер определяет сам.
- **Ничья:** `offer` ставит `drawOfferBy`; повторное `offer` того же игрока ничего не меняет, встречное `offer` соперника = согласие. Любой ход снимает предложение. `accept`/`decline` — только соперник предложившего, иначе `no_offer`.
- **Только online:** ходы, сдача и ничья через сервер есть только у `online`; для `vs_ai`/`local` → `forbidden`. Вошедший пользователь, который не играет в партии, получает `not_found`.
- **Часы в онлайне пока не поддерживаются:** `timeControl` для `online` должен быть `null`, иначе `invalid_params`.

Детали аутентификации:
- **Гость → аккаунт:** `POST /auth/register` с заголовком `Authorization: Bearer <accessToken гостя>` превращает гостя в обычный аккаунт: тот же `profile.id`, партии сохраняются, старые refresh-токены гостя отзываются. Без заголовка создаётся новый аккаунт.
- **Валидация** (`invalid_params`): `email` — валидный адрес; `password` — 8–72 символа; `username` — `^[A-Za-z0-9_]{3,20}$`. `email` и `username` уникальны без учёта регистра.
- **Refresh-токен одноразовый:** каждый `POST /auth/refresh` возвращает новую пару, старый refresh-токен больше не принимается (`invalid_token`).
- Нет токена, он просрочен или неверен на защищённом эндпоинте → HTTP 401 `unauthorized`. Клиент делает `POST /auth/refresh` и повторяет запрос.
- Чужая партия отдаётся как `not_found` (её существование не раскрывается).

Формат ошибки (HTTP 4xx): `{ error: { code: string; message: string } }`. Сервер публикует OpenAPI на `/v3/api-docs`.

## 4. WebSocket (онлайн-игра)

Endpoint `/ws` (STOMP поверх WebSocket), токен в заголовке `Authorization` при `CONNECT`.

- Подписка: `/topic/games/{gameId}` — события партии. Подписаться может только участник партии, иначе STOMP `ERROR`.
- Ходы отправляются через REST (`POST /games/{id}/moves`), не через сокет: проще ретраи и ошибки.

События от сервера:

```ts
type GameEvent =
  | { type: 'move'; move: Move; game: Pick<Game, 'currentFen' | 'status' | 'result' | 'endReason'> }
  | { type: 'joined'; game: Game }
  | { type: 'draw_offer'; by: Color }
  | { type: 'draw_declined'; by: Color }
  | { type: 'game_over'; game: Game }
  | { type: 'presence'; online: { w: boolean; b: boolean } };
```

После переподключения клиент делает `GET /games/{id}` и сверяет `ply`.

`presence` отправляется при каждой подписке и отписке/разрыве: игрок онлайн, пока у него есть хотя бы одна подписка на топик партии. `draw_declined.by` — цвет отклонившего.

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
createEngine(): Engine;
interface Engine {
  bestMove(fen: FEN, level: AiLevel, signal?: AbortSignal): Promise<UCI>;
  evaluate(fen: FEN, opts: { depth: number; multiPv?: number }): Promise<{ eval: Eval; lines: UCI[][] }>;
  dispose(): void;
}

// Разбор партии
analyzeGame(pgn: string, opts: { depth: number; onProgress?: (ply: number, total: number) => void }): Promise<Analysis>;
classifyMove(evalBefore: Eval, evalAfter: Eval, color: Color): MoveClass;
```

Уровни ИИ: 1–8 маппятся на Stockfish `Skill Level` и ограничение времени/глубины; таблица — в `packages/chess-core/README.md`.

## 6. 3D-ассеты (владелец — UX/UI, потребитель — Frontend)

- Формат GLB, ось Y вверх, 1 единица = 1 клетка, фигура стоит в начале координат.
- Имена файлов: `pieces/<set>/<color>-<piece>.glb`, `piece ∈ {k,q,r,b,n,p}`, `set ∈ {light-order, dusk-order}`.
- Анимации внутри GLB с именами: `idle`, `move`, `attack`, `death`.
- Доска: `board/board.glb`, клетки как отдельные меши `sq_a1` ... `sq_h8`.
