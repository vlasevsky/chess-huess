# @chess/contract

Общие TS-типы из [`docs/contract.md`](../../docs/contract.md) (§1–4). Владелец — Logic (совместно с владельцами контракта).

```ts
import type { Game, Move, Analysis, GameEvent, ApiError, ApiEndpoints } from '@chess/contract';
import { END_REASONS, API_ERROR_CODES, API_BASE_PATH, gameTopic } from '@chess/contract';
```

- Перечисления — `as const`-массивы (`COLORS`, `GAME_MODES`, `END_REASONS`, `MOVE_CLASSES`, `API_ERROR_CODES`…), типы выводятся из них. Можно использовать для рантайм-проверок.
- Константы правил онлайна (v0.5): `TIME_CONTROL_PRESETS`, `AI_LEVEL_NAMES`, `AVATAR_IDS`, `PRESENCE_STATUSES`, `FIRST_MOVE_TIMEOUT_MS`, `INVITE_TTL_MS`, `IDLE_AFTER_MS`, `ACTIVITY_THROTTLE_MS`, `SERVER_NOW_HEADER`, помощники `isAvatarId`, `isValidDisplayName`, `timeControlLabel`, `gameActivityDestination`.
- `ApiEndpoints` — карта `"МЕТОД путь" → { req, res, errors }` по таблице §3.
- `src/progress.ts` — прогресс аккаунта: каталоги и цены, действия, настройки и эталонный предрасчёт переноса `previewGuestImport` (примеры — `fixtures/guest-import.json`).
- Тест `test/contract.test.ts` парсит `docs/contract.md` и падает, если перечисления, коды ошибок, эндпоинты или типы событий WS разошлись с документом.

Пакет отдаёт исходники (`exports` → `src/index.ts`), `apps/web` транспилирует его через `transpilePackages`. Скрипты: `pnpm typecheck`, `pnpm test`.

Изменения — только отдельным PR `contract: ...` вместе с правкой `docs/contract.md`.
