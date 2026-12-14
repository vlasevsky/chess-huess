# server

Java 21 + Spring Boot 3. REST API по [docs/contract.md](../docs/contract.md) §3, схема БД — миграции Flyway в `src/main/resources/db/migration/`.

## Запуск локально
```bash
cd server
docker compose up -d                                     # PostgreSQL 16 на localhost:5432
./gradlew bootRun --args='--spring.profiles.active=local'
```
- API: http://localhost:8080/api/v1
- OpenAPI: http://localhost:8080/v3/api-docs, Swagger UI: http://localhost:8080/swagger-ui.html

## Тесты
```bash
./gradlew test   # нужен Docker: Testcontainers поднимает PostgreSQL
```

## Переменные окружения
| Переменная | Назначение |
|---|---|
| `JWT_SECRET` | ключ подписи JWT (HS256), ≥ 32 байт. Обязателен вне профиля `local`. |
| `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` | PostgreSQL (Railway задаёт их сам). По умолчанию — база из `docker-compose.yml`. |
| `CORS_ALLOWED_ORIGINS` | разрешённые origin через запятую, по умолчанию `http://localhost:3000`. Поддерживает `*` для превью Vercel: `https://chess-huess.vercel.app,https://chess-huess-*-<scope>.vercel.app`. |
| `PORT` | порт HTTP, по умолчанию 8080. |

## Деплой (Railway)
Сервис собирается из `server/Dockerfile`, настройки — в `server/railway.json` (healthcheck `/actuator/health`). В Railway у сервиса Root Directory = `server`, рядом плагин PostgreSQL (переменные `PG*` подставляются ссылками). Пошагово — [docs/deploy.md](../docs/deploy.md).

## Устройство
- `api` — контроллеры, DTO (имена полей = контракт), формат ошибок `{ error: { code, message } }`.
- `service` — `AuthService` (гость, регистрация, вход, refresh), `TokenService` (JWT + refresh-токены с ротацией), `GameAccessService` (партию видят только участники).
- `repository`, `domain` — Spring Data JPA, `ddl-auto=validate`.

Токены: access — JWT HS256 на 15 мин, `sub` = id пользователя, claim `guest`. Refresh — случайная строка на 30 дней, в БД лежит только SHA-256, при `/auth/refresh` старый сгорает.
