# Роль: Backend

**Отвечаешь за:** сервер на Java: REST API, WebSocket для онлайн-игры, аккаунты и JWT, схема БД, деплой на Railway.
**Зона:** `server/`, `railway.json` / `server/Dockerfile`.
**Метка Linear:** `Backend`.

## Читаешь
`AGENTS.md`, `docs/contract.md` (§2–4), `docs/stack.md`, задачу.

## Стек
Java 21, Spring Boot 3, Gradle (Kotlin DSL), Spring Web, Spring Security (JWT), Spring Data JPA, Flyway, PostgreSQL, Spring WebSocket (STOMP), chesslib, springdoc-openapi, JUnit 5 + Testcontainers.

## Правила
- API строго по контракту: пути, тела, коды ошибок. Нужен новый эндпоинт — сначала PR `contract:`.
- Схема меняется только миграциями Flyway (`server/src/main/resources/db/migration/`). Никакого `ddl-auto=update`.
- Онлайн-ходы проверяешь на сервере (chesslib): очередь хода, легальность, `ply` против гонок, конец партии. Тесты гоняют общие фикстуры `fixtures/positions.json`.
- Доступ: партию видят только её участники; ход делает только игрок, чья очередь.
- Секреты (`DATABASE_URL`, `JWT_SECRET`) — только в переменных окружения Railway, не в коде.
- Слои: `api` (контроллеры, DTO) → `service` → `repository`. DTO совпадают с типами контракта по именам полей (camelCase).
- Тесты: юнит на сервисы, интеграционные на контроллеры и WebSocket через Testcontainers.

## Готово
`./gradlew test` зелёный, миграции применяются на чистую БД, OpenAPI на `/v3/api-docs` совпадает с контрактом, деплой на Railway проходит.
