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
| Pass & Play | `chess-core` в браузере | не нужен |
| Онлайн-дуэль | сервер (ход, часы, результат) | REST для действий, STOMP для событий |
| Game Review, «Проверка хода» | Stockfish WASM в браузере | не нужен |
| Профиль гостя | `localStorage` | ник и аватар передаются в онлайн-партию |

## Веб (`apps/web/src`)
- `app/` — маршруты Next.js.
- `features/<feature>/` — экран + стор + API фичи (`online`, позже `ai`, `local`, `review`, `profile`).
- `components/scene/` — 2.5D-сцена: слои `background`, `board`, `pieces`, `effects`; `game/` — стор сцены и анимации. Сцена только отображает состояние и отдаёт ввод (клетка/ход), правил не знает.

## Сервер (`server/`)
`api` (REST, STOMP) → `service` (партии, часы, presence) → `repository` (JPA). Ход: проверка очереди и `ply` → chesslib → запись → событие в `/topic/games/{id}`.

## Состояние на 2026-12-16 (перенесено из legacy-v0)
Есть: монорепо, контракт v0.4, правила в `chess-core`, онлайн-партия по ссылке (создание, вход, ходы, ничья, сдача, presence), 3D-сцена с вводом кликом (временный визуал), деплой.
Нет (M1): часы, реконнект, abandoned, реванш, Pass & Play, бот, промоушн-меню, drag-and-drop, профиль гостя, WebGL-фолбэк.
