# @chess/chess-core

Правила, движок и анализ по [`docs/contract.md` §5](../../docs/contract.md). Владелец — Logic.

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

## Общие фикстуры

`fixtures/positions.json` — позиции (FEN → отсортированные легальные ходы в UCI + статус), короткие партии и нелегальные ходы. Их прогоняют `test/rules.test.ts` и серверный `RulesFixturesTest` (chesslib), чтобы правила на клиенте и сервере не разошлись.

Пересобрать: `pnpm --filter @chess/chess-core fixtures`, затем проверить diff глазами (особенно число ходов в perft-позициях).

## Движок и анализ

Пока не реализованы: CHE-6 (Stockfish) и CHE-7 (анализ).
