# Свой сервер вместо Vercel и Railway

Пока сервера нет, ничего отсюда не работает само: сайт выкладывают Vercel и Railway ([docs/deploy.md](../docs/deploy.md)).

Один сервер, четыре контейнера: Caddy (HTTPS), сайт, API со Stockfish, PostgreSQL. Наружу открыты только 80 и 443 и SSH. Сайт и API на одном адресе: `https://www.chessberry.app`, `/api/v1`, `/ws`.

| Файл | Зачем |
|---|---|
| `setup-server.sh` | один раз настроить новый сервер |
| `compose.yml`, `caddy/Caddyfile`, `.env.example` | что и с какими настройками запускается |
| `deploy.sh` | выложить коммит; не поднялся — вернуть прошлую версию |
| `backup.sh`, `restore.sh` | копия базы в R2 и восстановление |
| `move-db.sh`, `counts.sql` | перенос базы с Railway со сверкой строк |
| `ctl.sh` | `docker compose` с настройками сервера: `ctl.sh ps`, `ctl.sh logs -f api` |
| `test.sh` | проверка всего этого на одной машине, идёт в CI (`stack`) |

## 1. Сервер
Ubuntu 24.04, 4 vCPU, 8 ГБ, свой SSH-ключ при создании.

```bash
ssh-keygen -t ed25519 -N '' -f chessberry-deploy          # на своём компьютере: ключ для GitHub Actions
scp deploy/setup-server.sh root@СЕРВЕР:
ssh root@СЕРВЕР "DEPLOY_PUBLIC_KEY='$(cat chessberry-deploy.pub)' bash setup-server.sh"
```

Затем на сервере создать `/opt/chessberry/.env` по [образцу](.env.example): владелец `deploy`, права 600. `JWT_SECRET` — тот же, что на Railway. Остальные переменные API сверить с Railway.

## 2. Копии базы
1. Cloudflare → R2 → новый бакет и ключ с правом Object Read & Write только на него.
2. `age-keygen -o chessberry-backup.txt` на своём компьютере. Открытый ключ (`age1…`) — в `.env`, сам файл хранить в менеджере паролей. **Без него копии не открыть.**

## 3. GitHub
Settings → Secrets and variables → Actions:

| Вид | Имя | Значение |
|---|---|---|
| Secret | `DEPLOY_SSH_KEY` | содержимое `chessberry-deploy` |
| Secret | `DEPLOY_HOST` | IP сервера |
| Secret | `DEPLOY_KNOWN_HOSTS` | вывод `ssh-keyscan IP` |
| Variable | `SITE_HOST` | на репетиции `new.chessberry.app`, потом `www.chessberry.app` |
| Variable | `GOOGLE_CLIENT_ID` | как на Vercel |
| Variable | `ALBUM_PLAY`, `EXP_COMPACT_QUESTS`, `EXP_RESUME_PRIMARY` | как `NEXT_PUBLIC_…` на Vercel, если там заданы |
| Variable | `DEPLOY_ENABLED` | `true` включает выкладку при каждом merge в `main-sandbox` |

`NEXT_PUBLIC_TEST_SHOP` сюда не передаётся намеренно: она раздаёт мозги бесплатно.

После первой сборки сервер не сможет скачать образы: GitHub создаёт их закрытыми. Открыть оба (`chess-huess-web`, `chess-huess-api`): профиль → Packages → Package settings → Change visibility → Public, и перезапустить упавший шаг. Секретов в образах нет.

## 4. Репетиция
1. В `.env`: `SITE_HOST=new.chessberry.app`, строку `REDIRECT_HOST` убрать. В Cloudflare — запись A `new` на IP сервера, режим DNS only. В Google → Clients добавить `https://new.chessberry.app`.
2. Включить `DEPLOY_ENABLED` и влить любой PR. Первая выкладка идёт на пустую базу.
3. Перенести копию базы: `sudo -u deploy SOURCE_DATABASE_URL='…' /opt/chessberry/repo/deploy/move-db.sh`, затем `ctl.sh up -d --wait`. Railway при этом только читается.
4. Проверить вход по почте и через Google, партию с другом с двух устройств, рейтинговую с ИИ-игроком, превью ссылки в Telegram.
5. Включить копии: `systemctl enable --now chessberry-backup.timer`, запустить одну сразу (`systemctl start chessberry-backup`) и восстановить её через `restore.sh`.

## 5. День переезда
1. За день: TTL записей `www` и `@` в Cloudflare — 5 минут. Влить PR с новым текстом `/privacy`: хостинг, копии базы, 14 дней хранения копий удалённых аккаунтов.
2. `SITE_HOST=www.chessberry.app` и `REDIRECT_HOST=chessberry.app` в `.env`, `SITE_HOST` в GitHub; перезапустить последнюю выкладку. Сертификат появится после смены DNS.
3. Дождаться, когда нет партий с часами. Остановить API на Railway.
4. `move-db.sh`. Не сошлись строки — дальше не идти, снова запустить API на Railway.
5. `ctl.sh up -d --wait`. В Cloudflare записи `www` и `@` → A на IP сервера, DNS only. Если сертификата нет больше пары минут: `ctl.sh restart caddy`.
6. Проверить список из репетиции. Открытые раньше вкладки нужно обновить.
7. Railway и Vercel не удалять две недели.

**Откат.** Пока никто не играл на новом сервере: вернуть DNS и запустить API на Railway. Позже сначала вернуть данные: `ctl.sh stop api`, затем

```bash
deploy/ctl.sh exec -T db pg_dump -U chess -Fc --no-owner chess > back.dump
docker run --rm -i postgres:ВЕРСИЯ pg_restore --clean --if-exists --no-owner --exit-on-error --single-transaction -d 'АДРЕС_БАЗЫ_RAILWAY' < back.dump
```

## Когда что-то сломалось
- **Плохая версия:** влить revert. Если вместе с ней прошла миграция, старый API может не работать с новой схемой; база до выкладки лежит в `/opt/chessberry/dumps/before-….dump`.
- **Сервер потерян:** новый сервер по шагам 1 и 3, выкладка, последняя копия из R2: `age -d -i chessberry-backup.txt -o db.dump chess-….dump.age`, `restore.sh db.dump`, DNS. Теряется не больше 6 часов.
- **Раз в месяц** восстанавливать свежую копию на своём компьютере: непроверенная копия — не копия.
