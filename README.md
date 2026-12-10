# chess-huess

3D-шахматы в стиле «волшебного замка». Сначала веб, потом мобильное приложение (Expo).

## MVP
- Игра против компьютера (Stockfish, уровни сложности).
- Игра друг против друга: локально на одном экране и онлайн по ссылке.
- Анализ ходов и разбор партий: оценка позиции, лучшие ходы, пометки ошибок (?!, ?, ??).
- 3D-доска и фигуры в оригинальном стиле «магические шахматы» (см. [docs/art-direction.md](docs/art-direction.md)).

## Как устроена работа
Каждую часть делает отдельный агент со своей ролью и своим контекстом:

| Роль | Файл правил | Зона в репозитории |
|---|---|---|
| Design | [agents/design.md](agents/design.md) | `docs/design/`, `apps/web/public/assets/` |
| Frontend | [agents/frontend.md](agents/frontend.md) | `apps/web/` |
| Backend | [agents/backend.md](agents/backend.md) | `server/` |
| Logic | [agents/logic.md](agents/logic.md) | `packages/chess-core/` |
| QA | [agents/qa.md](agents/qa.md) | `e2e/`, тесты во всех пакетах |

Общие правила для всех: [AGENTS.md](AGENTS.md). Общий контракт данных и API: [docs/contract.md](docs/contract.md). Стек: [docs/stack.md](docs/stack.md).

Задачи живут в Linear (команда CHE, проект «Chess impl»). Метка задачи = роль агента.

## Структура (план)
```
apps/web/              Next.js + react-three-fiber
packages/contract/     общие TS-типы (из docs/contract.md)
packages/chess-core/   правила, движок, анализ
server/                Java 21 + Spring Boot (REST, WebSocket, PostgreSQL)
e2e/                   Playwright
docs/                  контракт, стек, арт-дирекшн
agents/                правила ролей
```
