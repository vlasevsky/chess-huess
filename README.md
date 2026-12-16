# Chess-Huess

Классические шахматы в браузере в тёплой казуальной 2.5D-обёртке («мобильное фэнтези»). Регистрация не нужна, разбор партий бесплатный.

Продуктовые документы живут в Linear (команда CHE), они первичны:
**Концепт v1.0**, **Роадмап**, **UX/UI**, **Art**, **3D\***, **Процесс разработки**.
В репозитории лежат технические документы, которые из них следуют.

## v1.0 (P0)
- Игра против ИИ (Stockfish WASM в браузере, 3–5 уровней).
- Онлайн-дуэль по ссылке без регистрации, реконнект, реванш.
- Вдвоём на одном экране (Pass & Play).
- Таймеры `1+1`, `3+2`, `5+0`, `10+0`, без лимита. Сдаться, ничья, превращение.
- Бесплатный Game Review: `!!` `!` `?` `??`, точность в %, карточка итогов.
- «Проверка хода» в партии: 1 раз бесплатно, только статус без лучшего хода.
- Гостевой профиль: ник + 1 из 3 аватарок (localStorage).

## Документы
| Что | Где |
|---|---|
| Правила для всех агентов | [AGENTS.md](AGENTS.md) |
| Роли | [agents/](agents/) |
| Как идёт работа: кто куда ходит, DoD | [docs/process.md](docs/process.md) |
| Архитектура (ведёт Lord) | [docs/architecture.md](docs/architecture.md) |
| Стек и бюджеты | [docs/stack.md](docs/stack.md) |
| Контракт API и типов | [docs/contract.md](docs/contract.md) |
| Арт-дирекшн (выжимка из Art) | [docs/art-direction.md](docs/art-direction.md) |
| Деплой | [docs/deploy.md](docs/deploy.md) |

## Структура
```
apps/web/              Next.js + react-three-fiber (2.5D-сцена, UI)
packages/contract/     общие TS-типы из docs/contract.md
packages/chess-core/   правила (chess.js), Stockfish WASM, анализ и разметка ходов
server/                Java 21 + Spring Boot: онлайн-партии, WebSocket, PostgreSQL
fixtures/              общие позиции для проверки правил TS ↔ Java
e2e/                   Playwright
docs/  agents/         документация и роли
```
