# Деплой

Переезд на свой сервер готовится: [deploy/README.md](../deploy/README.md). До него всё работает как описано здесь.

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
   | `GOOGLE_CLIENT_ID` | OAuth client ID из Google Cloud (`….apps.googleusercontent.com`) |
   | `CLIENT_IP_HEADER` | `X-Real-IP`: без него лимит попыток входа один на всех игроков |
5. Проверка: `https://<имя>.up.railway.app/actuator/health` → `{"status":"UP"}`.

## 2. Vercel (веб)
1. vercel.com → **Sign up / Log in with GitHub** → **Add New → Project** → импорт `chess-huess`.
2. **Root Directory**: `apps/web`. Framework — Next.js (определится сам), команды сборки не трогать: pnpm и монорепо Vercel понимает по `pnpm-lock.yaml`.
3. **Environment Variables**: `NEXT_PUBLIC_API_URL` = `https://<имя>.up.railway.app/api/v1`, для Production и Preview. Туда же `NEXT_PUBLIC_GOOGLE_CLIENT_ID` = тот же client ID, что на Railway; без него кнопка Google скрыта.
4. **Deploy**. Прод-домен будет `https://chess-huess.vercel.app` (или с суффиксом, если имя занято).
5. Превью PR: Vercel сам комментирует ссылку в каждом PR. `apps/web/vercel.json` пропускает сборку, если PR не трогает веб и его зависимости (`turbo-ignore`).

## 3. CORS
Посмотри адрес любого превью: `https://chess-huess-git-<ветка>-<scope>.vercel.app`. На Railway поставь:

```
CORS_ALLOWED_ORIGINS=https://chess-huess.vercel.app,https://chess-huess-*-<scope>.vercel.app
```

Сервер принимает `*` в origin (Spring `allowedOriginPatterns`), так что превью всех веток работают без правок.

## 4. Вход через Google
Google Cloud → **Google Auth Platform → Clients** → клиент типа Web application:
- **Authorized JavaScript origins**: `https://chess-huess.vercel.app`, `http://localhost` и `http://localhost:3000`. Маски Google не принимает, поэтому на превью Vercel кнопка Google не работает, пока адрес превью не добавлен руками.
- Redirect URI и client secret не нужны: вход идёт через Google Identity Services, сервер проверяет ID-токен по открытым ключам.
- **Audience → Publish app**, иначе войдут только тестовые пользователи.

## Переменные окружения — сводка
| Где | Переменная | Назначение |
|---|---|---|
| Vercel | `NEXT_PUBLIC_API_URL` | базовый адрес REST API, с `/api/v1` |
| Vercel | `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | client ID для кнопки Google |
| Vercel | `NEXT_PUBLIC_TEST_SHOP` | `1` — тестовый магазин мозгов. В Production не задавать, см. ниже |
| Vercel | `NEXT_PUBLIC_ALBUM_PLAY` | `1` — «Сыграть» у закрытых монстров альбома. По умолчанию нет, см. ниже |
| Railway | `JWT_SECRET`, `PG*`, `CORS_ALLOWED_ORIGINS`, `GOOGLE_CLIENT_ID`, `CLIENT_IP_HEADER`, `PORT` (Railway задаёт сам) | см. `server/README.md` |

## Тестовый магазин мозгов (CHE-261)
Платежей пока нет, поэтому в публичной версии наборы мозгов скрыты. Переменной `NEXT_PUBLIC_TEST_SHOP` по умолчанию нет — это и есть публичная версия.

- **Включить** наборы «Получить для теста»: `NEXT_PUBLIC_TEST_SHOP=1` в `apps/web/.env.local` или в Vercel **только для Preview**. Значение вшивается при сборке: после изменения нужен новый деплой.
- **В Production не задавать:** наборы начисляют мозги бесплатно.
- Тестовые мозги учитываются отдельно (`testGranted` в `chess.brains.v1`), стартовая сумма — в `startBalance`; перенос в аккаунт их исключает: `apps/web/README.md`, «Магазин мозгов».

## «Сыграть» в альбоме (CHE-297)
Проверяемый вариант: кнопка на карточке закрытого монстра ведёт к партии с нужными настройками ([docs/design/album.md](design/album.md)). Переменной `NEXT_PUBLIC_ALBUM_PLAY` по умолчанию нет: кнопок не видно, `/goal/…` отвечает 404.

- **Включить:** `NEXT_PUBLIC_ALBUM_PLAY=1` в `apps/web/.env.local` или в Vercel для Preview. Значение вшивается при сборке: после изменения нужен новый деплой.
- **Выключить:** убрать переменную и пересобрать. Сохранения вариант не меняет, чистить нечего.
