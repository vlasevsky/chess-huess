# @chess/chess-core

Правила, движок и анализ по [`docs/contract.md` §5](../../docs/contract.md). Владелец — Frontend.

## Правила (CHE-5)

```ts
import { createGame } from '@chess/chess-core';

const g = createGame();            // или createGame(fen)
g.legalMoves('e2');                // [{ from, to, san, uci, promotion? }]
const m = g.move('e2e4');          // Move из контракта или null, если ход нелегальный
g.status();                        // { over, result, reason, inCheck }
```

- Обёртка над [chess.js](https://github.com/jhlywa/chess.js); своя генерация ходов не пишется.
- `move(uci)` возвращает `Move` с пустым `gameId` и `clockMs: null` — их заполняет вызывающий (сервер или UI).
- Превращение без фигуры (`a7a8`) считается нелегальным: UI обязан спросить фигуру.
- Порядок проверки конца партии: мат → пат → недостаток материала → троекратное повторение → правило 50 ходов. Сервер (chesslib) проверяет в том же порядке.
- Троекратное повторение видно только по истории ходов: позиция, созданная из одного FEN, его не знает.
- Помощники: `START_FEN`, `nextPly(fen)` (номер следующего полухода), `isValidFen(fen)`.

## Взятые фигуры и перевес (CHE-55)

`materialOf(fen, initialFen = START_FEN)` → `{ captured: { w, b }, advantage: { w, b } }`. `captured[c]` — фигуры соперника, взятые стороной `c`, от пешек к ферзю; `advantage[c]` — перевес по стоимости фигур на доске (`PIECE_VALUES`: 1/3/3/5/9), у отстающей стороны 0. Считается только по позиции, без истории: превращённые фигуры сверх начальных — бывшие пешки (эти пешки не «взяты»), а перевес их учитывает.

## Общие фикстуры

`fixtures/positions.json` — позиции (FEN → отсортированные легальные ходы в UCI + статус), короткие партии и нелегальные ходы. Их прогоняют `test/rules.test.ts` и серверный `RulesFixturesTest` (chesslib), чтобы правила на клиенте и сервере не разошлись.

Пересобрать: `pnpm --filter @chess/chess-core fixtures`, затем проверить diff глазами (особенно число ходов в perft-позициях).

## Движок (CHE-24)

Stockfish 19 WASM, lite single-threaded сборка из npm-пакета [`stockfish`](https://github.com/nmrugg/stockfish.js) (GPLv3). В браузере крутится в Web Worker, главный поток не блокируется.

```ts
import { createEngine } from '@chess/chess-core';

const engine = createEngine();                       // воркер создаётся лениво, при первом запросе
const ac = new AbortController();
const uci = await engine.bestMove(fen, 3, ac.signal); // ход ИИ уровня 3
ac.abort();                                           // промис → AbortError, движок шлёт stop

const { eval: ev, lines } = await engine.evaluate(fen, { depth: 14, multiPv: 3, signal });
// ev — со стороны белых; lines[i] — линия i в UCI, lines[0][0] — лучший ход
engine.dispose();
```

- **Файл движка не в бандле.** Веб копирует `stockfish-19-lite-single.{js,wasm}` и `COPYING.txt` в `apps/web/public/engine/` скриптом `pnpm --filter @chess/web engine` (запускается перед `dev` и `build`; папка в `.gitignore`). URL по умолчанию — `DEFAULT_ENGINE_URL` (`/engine/stockfish-19-lite-single.js`), свой — `createEngine({ workerUrl })`. Почему так — `docs/stack.md`.
- **Lite single-threaded:** ≈1.9 МБ, не требует `SharedArrayBuffer` и заголовков COOP/COEP, работает на любом статическом хостинге.
- **Очередь.** Движок один, запросы выполняются по одному в порядке вызова. Отменённый в очереди запрос движок не трогает; отмена во время расчёта шлёт `stop` и ждёт `bestmove`, поэтому следующий запрос стартует с чистого состояния.
- **Отмена** есть у `bestMove(…, signal)` (контракт) и у `evaluate(…, { signal })` (расширение, нужно для подсказок и разбора). Промис отклоняется с `signal.reason` — по умолчанию `DOMException` с `name === 'AbortError'`.
- **`evaluate`** считает полной силой (`Skill Level 20`). Оценка — со стороны белых, как в контракте (`Eval`). Мат на доске → `{ type: 'mate', value: 0 }`, пат → `{ type: 'cp', value: 0 }`, `lines: []` (движок не вызывается).
- **`bestMove`** в позиции без ходов отклоняется с ошибкой «Нет легальных ходов»; неверный FEN — ошибка chess.js.
- **Node** (тесты, скрипты): `createNodeEngine()` из `@chess/chess-core/node` — тот же движок в дочернем процессе. В браузерный код этот модуль не импортировать.
- `ENGINE_NAME` (`'stockfish-19-lite-wasm'`) — значение поля `Analysis.engine`.

### Уровни ИИ

`AiLevel` 1–5 из контракта → параметры Stockfish (`AI_LEVEL_PARAMS` в `src/engine/levels.ts`, меняются вместе с этой таблицей). Срабатывает тот предел (глубина или время), что наступит раньше. Имена уровней — из контракта (§5).

| Уровень | Имя | Skill Level | Глубина | Время, мс | Случайный ход |
|---|---|---|---|---|---|
| 1 | Ученик | 0 | 1 | 50 | 60% |
| 2 | Подмастерье | 3 | 3 | 120 | 10% |
| 3 | Чародей | 8 | 6 | 300 | — |
| 4 | Мастер | 14 | 10 | 700 | — |
| 5 | Архимаг | 20 | 18 | 1200 | — |

«Случайный ход» — с этой вероятностью ИИ играет случайный легальный ход, не спрашивая движок. Даже `Skill Level 0` у Stockfish почти не зевает фигуры, а младший уровень должен проигрывать новичку. Источник случайности подменяется: `createEngine({ random })`.

Проверка силы (долго, ~2–3 мин, в CI не идёт): `ENGINE_STRENGTH=1 pnpm --filter @chess/chess-core test -- engine.strength`. Там «новичок» — бот, который ставит мат в 1, иначе берёт самую ценную фигуру не глядя на защиту, иначе ходит случайно.

## Анализ

Пока не реализован: `analyzeGame`, `classifyMove` (отдельные задачи).
