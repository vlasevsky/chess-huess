# Контракт (черновик v0.1)

Общий для всех ролей. Изменения — отдельным PR `contract: ...`. Типы дублируются в `packages/contract/src/index.ts`.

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

## 2. Модели данных (Supabase / Postgres)

```ts
interface Profile {
  id: UUID;                 // = auth.users.id
  username: string;
  avatarUrl: string | null;
  rating: number;           // по умолчанию 1200
  createdAt: ISODate;
}

interface Game {
  id: UUID;
  mode: GameMode;
  status: GameStatus;
  whiteId: UUID | null;     // null = ИИ или гость
  blackId: UUID | null;
  aiLevel: AiLevel | null;  // только для vs_ai
  timeControl: TimeControl | null;
  initialFen: FEN;          // обычно стартовая позиция
  currentFen: FEN;
  pgn: string;
  result: GameResult;
  endReason: EndReason | null;
  inviteCode: string | null; // для online, короткий код в ссылке
  createdAt: ISODate;
  updatedAt: ISODate;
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

Таблицы: `profiles`, `games`, `moves`, `analyses`. RLS: партию читают её участники; `vs_ai` и `local` пишет только владелец; `online` ходы пишет только Edge Function.

## 3. API бэкенда (Supabase Edge Functions)

Все вызовы с JWT пользователя (гости — анонимный вход Supabase).

| Функция | Вход | Выход | Ошибки |
|---|---|---|---|
| `POST /games` | `{ mode, aiLevel?, timeControl?, color?: Color \| 'random' }` | `Game` | `invalid_params` |
| `POST /games/:id/join` | `{ inviteCode }` | `Game` | `not_found`, `already_full` |
| `POST /games/:id/move` | `{ uci, ply }` | `{ game: Game, move: Move }` | `not_your_turn`, `illegal_move`, `stale_ply`, `game_over` |
| `POST /games/:id/resign` | — | `Game` | `game_over` |
| `POST /games/:id/draw` | `{ action: 'offer' \| 'accept' \| 'decline' }` | `Game` | `no_offer`, `game_over` |
| `GET  /games/:id` | — | `{ game: Game, moves: Move[] }` | `not_found` |
| `GET  /me/games?limit&cursor` | — | `{ items: Game[], nextCursor }` | |
| `PUT  /games/:id/analysis` | `Analysis` | `Analysis` | `not_found` |

Формат ошибки: `{ error: { code: string; message: string } }`.

## 4. Realtime (онлайн-игра)

Канал `game:<gameId>`. События от сервера:

```ts
type GameEvent =
  | { type: 'move'; move: Move; game: Pick<Game, 'currentFen' | 'status' | 'result' | 'endReason'> }
  | { type: 'joined'; game: Game }
  | { type: 'draw_offer'; by: Color }
  | { type: 'game_over'; game: Game }
  | { type: 'presence'; online: { w: boolean; b: boolean } };
```

## 5. Интерфейс `packages/chess-core` (владелец — Logic)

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

## 6. 3D-ассеты (владелец — Design, потребитель — Frontend)

- Формат GLB, ось Y вверх, 1 единица = 1 клетка, фигура стоит в начале координат.
- Имена файлов: `pieces/<set>/<color>-<piece>.glb`, `piece ∈ {k,q,r,b,n,p}`, `set ∈ {light-order, dusk-order}`.
- Анимации внутри GLB с именами: `idle`, `move`, `attack`, `death`.
- Доска: `board/board.glb`, клетки как отдельные меши `sq_a1` ... `sq_h8`.
