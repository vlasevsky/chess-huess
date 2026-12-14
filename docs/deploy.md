# Деплой

| Что | Где | Когда деплоится |
|---|---|---|
| Веб `apps/web` | Vercel | `main` → прод, каждый PR → превью со своей ссылкой |
| API `server/` + PostgreSQL | Railway | `main` → прод (только если менялся `server/`) |

Порядок первого запуска: сначала Railway (нужен адрес API), потом Vercel, потом вписать домены Vercel в CORS на Railway.

## 1. Railway (API)
1. railway.com → **New Project → Deploy from GitHub repo** → `chess-huess`.
2. В проекте: **+ Create → Database → PostgreSQL**.
3. Сервис с репозиторием → **Settings**:
   - **Root Directory**: `/server`
   - **Config file path**: `/server/railway.json` (сборка из `server/Dockerfile`, healthcheck `/actuator/health`, деплой только при изменениях в `server/`)
   - **Networking → Generate Domain** → получится `https://<имя>.up.railway.app`.
4. **Variables** сервиса:
   | Переменная | Значение |
   |---|---|
   | `PGHOST` `PGPORT` `PGDATABASE` `PGUSER` `PGPASSWORD` | ссылки на Postgres: `${{Postgres.PGHOST}}` и т.д. (кнопка **Add Reference**) |
   | `JWT_SECRET` | случайная строка ≥ 32 символов, например `openssl rand -base64 48` |
   | `CORS_ALLOWED_ORIGINS` | пока `http://localhost:3000`, после шага 2 — домены Vercel |
5. Проверка: `https://<имя>.up.railway.app/actuator/health` → `{"status":"UP"}`.

## 2. Vercel (веб)
1. vercel.com → **Sign up / Log in with GitHub** → **Add New → Project** → импорт `chess-huess`.
2. **Root Directory**: `apps/web`. Framework — Next.js (определится сам), команды сборки не трогать: pnpm и монорепо Vercel понимает по `pnpm-lock.yaml`.
3. **Environment Variables**: `NEXT_PUBLIC_API_URL` = `https://<имя>.up.railway.app/api/v1`, для Production и Preview.
4. **Deploy**. Прод-домен будет `https://chess-huess.vercel.app` (или с суффиксом, если имя занято).
5. Превью PR: Vercel сам комментирует ссылку в каждом PR. `apps/web/vercel.json` пропускает сборку, если PR не трогает веб и его зависимости (`turbo-ignore`).

## 3. CORS
Посмотри адрес любого превью: `https://chess-huess-git-<ветка>-<scope>.vercel.app`. На Railway поставь:

```
CORS_ALLOWED_ORIGINS=https://chess-huess.vercel.app,https://chess-huess-*-<scope>.vercel.app
```

Сервер принимает `*` в origin (Spring `allowedOriginPatterns`), так что превью всех веток работают без правок.

## Переменные окружения — сводка
| Где | Переменная | Назначение |
|---|---|---|
| Vercel | `NEXT_PUBLIC_API_URL` | базовый адрес REST API, с `/api/v1` |
| Railway | `JWT_SECRET`, `PG*`, `CORS_ALLOWED_ORIGINS`, `PORT` (Railway задаёт сам) | см. `server/README.md` |
