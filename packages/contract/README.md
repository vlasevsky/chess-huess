# @chess-huess/contract

Общие TS-типы из [`docs/contract.md`](../../docs/contract.md) (v0.2, §1–4). Владелец — Logic (совместно с владельцами контракта).

```ts
import type { Game, Move, Analysis, GameEvent, ApiError, ApiEndpoints } from '@chess-huess/contract';
import { END_REASONS, API_ERROR_CODES, API_BASE_PATH, gameTopic } from '@chess-huess/contract';
```

- Перечисления — `as const`-массивы (`COLORS`, `GAME_MODES`, `END_REASONS`, `MOVE_CLASSES`, `API_ERROR_CODES`…), типы выводятся из них. Можно использовать для рантайм-проверок.
- `ApiEndpoints` — карта `"МЕТОД путь" → { req, res, errors }` по таблице §3.
- Тест `test/contract.test.ts` парсит `docs/contract.md` и падает, если перечисления, коды ошибок, эндпоинты или типы событий WS разошлись с документом.

Скрипты: `pnpm build` (tsc → `dist/`), `pnpm typecheck`, `pnpm test`.

Изменения — только отдельным PR `contract: ...` вместе с правкой `docs/contract.md`.
