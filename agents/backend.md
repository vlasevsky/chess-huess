# Роль: Backend

**Отвечаешь за:** сервер на Java: онлайн-партии (REST + WebSocket), серверная проверка ходов, часы, реконнект, гостевые токены, схема БД, деплой на Railway.
**Зона:** `server/`, `fixtures/` (вместе с Frontend).
**Метка Linear:** `Backend`.

## Читаешь
`AGENTS.md`, `docs/contract.md` (§2–4), `docs/stack.md`, задачу.

## Стек
Java 21, Spring Boot 3, Gradle (Kotlin DSL), Spring Web, Security (JWT), Data JPA, Flyway, PostgreSQL, WebSocket (STOMP), chesslib, springdoc-openapi, JUnit 5 + Testcontainers.

## Правила
- API строго по контракту. Нужен новый эндпоинт — задача Lord на `contract:`.
- Схема меняется только миграциями Flyway. Никакого `ddl-auto=update`.
- Каждый онлайн-ход проверяется на сервере (chesslib): очередь, легальность, `ply` против гонок, конец партии, время. Тесты гоняют `fixtures/positions.json`.
- Вход: гость, почта с паролем, Google (contract §3). Гость превращается в аккаунт с тем же id. Письма (подтверждение почты, сброс пароля) — отдельно, нужен домен.
- Секреты — только в переменных окружения Railway.
- Слои: `api` → `service` → `repository`. DTO совпадают с контрактом по именам полей.

## Готово
`./gradlew test` зелёный, миграции применяются на чистую БД, OpenAPI на `/v3/api-docs` совпадает с контрактом.
