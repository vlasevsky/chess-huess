# Архитектура (ведёт Lord)

## Модули
```
apps/web ──uses──> packages/chess-core ──> chess.js, Stockfish WASM (Web Worker)
   │                     │
   └──uses──> packages/contract <──сверка тестом── docs/contract.md
   │
   └──REST + STOMP──> server (Spring Boot) ──> PostgreSQL
                         └──> chesslib  (правила сверяются через fixtures/positions.json)
```

## Режимы и где живёт состояние
| Режим | Источник истины | Сервер |
|---|---|---|
| Против ИИ | `chess-core` в браузере | не нужен |
| Pass & Play | `chess-core` в браузере, часы — в сторе | не нужен |
| Онлайн-дуэль | сервер (ход, часы, результат, статусы присутствия) | REST для действий, STOMP для событий и сигнала активности |
| Game Review, «Проверка хода» | Stockfish WASM в браузере | не нужен |
| Профиль гостя | `localStorage` | `PATCH /me` после входа и при сохранении; ник и аватар видны сопернику через `PlayerInfo` |

## Веб (`apps/web/src`)
- `app/` — маршруты Next.js.
- `features/<feature>/` — экран + стор + API фичи (`online`, позже `ai`, `local`, `review`, `profile`).
- `components/scene/` — 2.5D-сцена: слои `background`, `board`, `pieces`, `effects`; `game/` — стор сцены и анимации. Сцена только отображает состояние и отдаёт ввод (клетка/ход), правил не знает.

## Сервер (`server/`)
`api` (REST, STOMP) → `service` (партии, часы, presence) → `repository` (JPA). Ход: проверка очереди и `ply` → chesslib → запись → событие в `/topic/games/{id}`.

Серверные таймеры (`service`) двигают партию без запроса клиента: флаг (истекли часы → `timeout`, при недостатке материала у соперника — ничья), 30 с на первый ход стороны (→ `aborted`), 24 ч в `waiting` (→ `aborted`), переход игрока в `idle` через 60 с без активности. Сроки флага, первого хода и приглашения переживают рестарт сервера: они восстанавливаются из БД (`clock`, `clockRunningSince`, `updatedAt`, `createdAt`). Каждый ответ REST несёт `X-Server-Now`, каждое событие — `serverNow`; клиент по ним считает сдвиг часов и рисует время сам, тиков по сокету нет.

## Состояние на 2026-12-17
Есть: монорепо, контракт v0.5, правила в `chess-core`, онлайн-партия по ссылке (создание, вход, ходы, ничья, сдача, presence), 3D-сцена с вводом кликом и drag-and-drop (временный визуал), меню превращения, фолбэк без WebGL, Stockfish WASM в `chess-core`, деплой.
Нет (M1): часы, реконнект, статусы присутствия (`online`/`idle`/`offline`), Pass & Play, экран игры с ботом, профиль гостя.
Позже: реванш (M3, CHE-43); `abandoned` в v1.0 не используется.
