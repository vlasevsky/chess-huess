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
chesslib берётся с JitPack (`jitpack.io`). Если он недоступен, соберите chesslib из исходников и положите в `~/.m2` как `com.github.bhlangonijr:chesslib:1.3.7`, плюс init-скрипт Gradle с `mavenLocal()`.

## Переменные окружения
| Переменная | Назначение |
|---|---|
| `JWT_SECRET` | ключ подписи JWT (HS256), ≥ 32 байт. Обязателен вне профиля `local`. |
| `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` | PostgreSQL (Railway задаёт их сам). По умолчанию — база из `docker-compose.yml`. |
| `CORS_ALLOWED_ORIGINS` | разрешённые origin через запятую, по умолчанию `http://localhost:3000`. Поддерживает `*` для превью Vercel: `https://chess-huess.vercel.app,https://chess-huess-*-<scope>.vercel.app`. |
| `GOOGLE_CLIENT_ID` | OAuth client ID из Google Cloud (публичный, тот же, что в вебе). Пусто — вход через Google отвечает `503 google_unavailable`, остальное работает. Client secret не нужен. |
| `CLIENT_IP_HEADER` | заголовок с адресом клиента для ограничения попыток. На Railway — `X-Real-IP`. Без прокси не задавать: клиент подставит любой адрес. |
| `RATED_ENABLED` | рейтинговая игра: `true` включает. По умолчанию выключена. |
| `AI_ENGINE_PATH` | путь к Stockfish для ИИ-игроков. В Docker-образе уже задан (`/usr/games/stockfish`). Пусто — тестовый движок: играет, но не в силу своего рейтинга. |
| `RATED_AI_ENABLED` | ИИ-игроки в рейтинговой игре: `false` — соперники только живые. По умолчанию включены. |
| `APP_RATED_WINDOW_START`, `APP_RATED_WINDOW_STEP`, `APP_RATED_WINDOW_EVERY`, `APP_RATED_WINDOW_MAX` | окно поиска соперника: начальная разница рейтингов, шаг, как часто растёт (`5s`) и потолок. По умолчанию 100, 25, `5s`, 300. Веб узнаёт их из `GET /config`, менять его не нужно. |
| `PORT` | порт HTTP, по умолчанию 8080. |

## Калибровка ИИ-игроков
Рейтинг ИИ-игрока должен совпадать с его силой, иначе неверным станет и рейтинг людей (CHE-201). Каждая из 20 настроек `StockfishLevel` сыграла не меньше 200 партий с соседними настройками и с тем же Stockfish в режиме `UCI_Elo` (1350–2250), рейтинг которого известен; точность ±50. Слабее 1350 известного соперника нет, там шкалу держит цепочка соседей. Якоря 300 ИИ-игроков стоят не дальше 25 от рейтинга своей настройки (миграция V17).

`UCI_Elo` — шкала шахматных программ, а не людей, поэтому сверка с людьми обязательна.

- **Раз в неделю:** `metrics/ai_strength.sql`. Если у настройки 100 партий и `diff` дальше 75, меняем в `StockfishLevel` её `noise` (больше — слабее), а не якорь.
- **После правки или смены движка** измерить заново, все настройки (около 40 минут на 4 ядрах) или только изменённые:
  ```bash
  ./gradlew calibrate -Pengine=/usr/games/stockfish -Pgames=200
  ./gradlew calibrate -Pengine=/usr/games/stockfish -Pgames=250 -Plevels=7,15
  ```
  Нужен Stockfish той же версии, что в `Dockerfile`. Таблицу из вывода перенести в `StockfishLevel`; якоря, если рейтинг настройки ушёл дальше 25, — новой миграцией по образцу V17.

| Настройка | Рейтинг | Настройка | Рейтинг |
|---|---|---|---|
| 1 | 589 | 11 | 1364 |
| 2 | 688 | 12 | 1457 |
| 3 | 756 | 13 | 1547 |
| 4 | 810 | 14 | 1629 |
| 5 | 850 | 15 | 1717 |
| 6 | 916 | 16 | 1805 |
| 7 | 1018 | 17 | 1879 |
| 8 | 1064 | 18 | 1937 |
| 9 | 1165 | 19 | 2112 |
| 10 | 1248 | 20 | 2220 |

## Деплой (Railway)
Сервис собирается из `server/Dockerfile`, настройки — в `server/railway.json` (healthcheck `/actuator/health`). В Railway у сервиса Root Directory = `server`, рядом плагин PostgreSQL (переменные `PG*` подставляются ссылками). Пошагово — [docs/deploy.md](../docs/deploy.md).

## Устройство
- `api` — контроллеры, DTO (имена полей = контракт), формат ошибок `{ error: { code, message } }`.
- `service` — `AuthService` (гость, регистрация, вход, Google, выход, refresh), `GoogleTokenVerifier` (проверка ID-токена по ключам Google), `AuthRateLimits` + `RateLimiter` (ограничение попыток), `TokenService` (JWT + refresh-токены с ротацией), `ProfileService` (ник и аватар: «Игрок #NNN» и аватар 1 по умолчанию, `PATCH /me`), `GameAccessService` (партию видят только участники), `GameService` (онлайн-партии: приглашение, ходы, сдача, ничья, реванш, часы; строка партии блокируется на время хода), `GameClockSweeper` (серверный таймер: флаг, 30 с на первый ход в партии с часами, 24 ч на `waiting`), `ChessRules` (правила на chesslib, сверяются с `fixtures/positions.json` в `RulesFixturesTest`), `GameEvents` (события в `/topic/games/{id}` после коммита).
- Часы (contract §4 «Часы»): остаток обеих сторон, `clock_running_since` и срок партии `deadline_at` лежат в `games`. Время хода — момент, когда сервер обработал запрос под блокировкой строки; ход после срока отклоняется `game_over`, а партия кончается по часам. Без запросов партии закрывает `GameClockSweeper` (опрос `deadline_at` раз в `app.clock.sweep-interval-ms`, по умолчанию 250 мс) — переживает рестарт и безопасен при нескольких инстансах. У идущей партии без лимита срока нет (`deadline_at` пуст); срок, оставшийся от прежней версии сервера, не учитывается. Каждый ответ несёт `X-Server-Now`, каждое событие STOMP — `serverNow`.
- Приглашение (contract §3 «Превью»): причину закрытия `Game.inviteCloseReason` выводит из времени отмены, отдельной колонки нет. Занятое место для чужих всегда `active`.
- Реванш (contract §3 «Реванш»): `games.rematch_offer_by`, `rematch_declined`, `rematch_game_id`. `POST /games/{id}/rematch` работает под блокировкой строки старой партии: согласие (`accept` или встречное `offer`) в той же транзакции создаёт новую `active`-партию (цвета поменяны, тот же `timeControl`, без `inviteCode`, `created_by` — предложивший) (с часами — со сроком «30 с на первый ход» от её `createdAt`), так что две встречные заявки дают ровно одну партию. События `rematch_offer` / `rematch_cancelled` / `rematch_declined` / `rematch` уходят в топик старой партии; подписка на `finished`-партию разрешена.
- Рейтинг (contract §3 «Рейтинговая игра»): `Glicko2` — чистый расчёт, `RatingService` применяет его в той же транзакции, где партия закончилась: строка партии уже заблокирована, потом блокируются оба игрока в порядке `id`. «Было — стало» лежит в `games.*_rating_*`, поэтому дважды партия не считается (следит и `CHECK` в БД). Отклонение и волатильность — `users.rating_deviation`, `rating_volatility`; пока игрок не играет, отклонение растёт со скоростью `app.rated.rd-period` и считается на лету от `last_rated_at`.
- Поиск соперника (contract §3 «Рейтинговая игра»): очередь — таблица `match_searches`, рестарт её не теряет. `SearchService` начинает и снимает поиск и создаёт партию пары; `Matchmaker` раз в `app.rated.matching-interval-ms` снимает поиски ушедших с сайта и ищет ближайшего по рейтингу в окне `app.rated.window` (берётся окно того, кто ждёт дольше). Пара сводится под блокировкой обоих игроков, оба поиска удаляются в той же транзакции: двух партий не выйдет ни при двух вкладках, ни при двух инстансах.
- ИИ-игроки (документ «Боты» в Linear): 300 строк `users` с `is_ai` и настройки в `ai_players` (миграция V13). В API они не помечены, войти под ними нельзя, в поиске друзей их нет. **В счётчиках аудитории их исключают по `is_ai`.** Не нашёл живого соперника за своё время поиска (`match_searches.ai_after`, числа в `app.rated.ai`) — `SearchService.matchAi` даёт свободного ИИ-игрока близкого рейтинга. Не дают занятого, недавнего и того, кто отказал игроку в реванше (`ai_refusals`). После партии рейтинг ИИ-игрока тянется к якорю. Свободных нет — поиск идёт дальше, в логе раз в минуту `ai-pool-empty`. `RATED_AI_ENABLED=false` оставляет в режиме только живых.
- Поведение ИИ-игрока (`ai/AiGameRunner`): раз в 100 мс делает шаг в каждой его партии через `GameService`, как человек. Ход и оценку даёт `ChessEngine`. Все числа — `app.ai-behavior`. Рестарт дольше `resume-within` или столько же молчащий движок — победа человека.
- Движок ИИ-игроков (CHE-200): `StockfishEngine` держит один процесс Stockfish 11 и говорит с ним по UCI. Поиск ограничен числом позиций, поэтому сила не зависит от нагрузки. Сила задаётся в `StockfishLevel` (20 уровней): сколько позиций и ходов смотрит движок и насколько ошибается в оценке каждого хода. Движок не отвечает — новые партии с ИИ-игроками не начинаются, начатые ждут `resume-within`. Локально: `apt install stockfish` и `AI_ENGINE_PATH=/usr/games/stockfish`; без него играет `MaterialEngine`, силы якоря он **не** даёт. Проверка на настоящем движке: `STOCKFISH_TEST_PATH=/usr/games/stockfish ./gradlew test --tests '*StockfishEngineTest*'`.
- Метрики режима — запросы в [`metrics`](metrics/README.md), поиски пишутся в `search_log`.
- История и статистика (contract §3 «История и статистика», `HistoryService`): `PUT /games/{id}` проигрывает присланную партию с ИИ через chesslib и сохраняет её один раз; `GET /me/games` листается курсором по `(finished_at, id)`, `GET /me/stats` считает итоги запросом. Время конца — `games.finished_at`: `updated_at` двигают предложения реванша. Время ходов (`moves.time_ms`) и число отмен (`games.takebacks`) присылает клиент; у онлайн-партий и у партий до V19 там `NULL` — неизвестно.
- Друзья и вызовы (contract §3 «Друзья», «Вызов друга на партию»): `FriendService`, `ChallengeService`, `PlayerService` (поиск и чужой профиль), таблицы `friendships`, `friend_requests`, `blocks`, `challenges`. Это связи без собственной логики, поэтому `FriendRepository` — обычный SQL. Любое изменение пары сначала блокирует строки обоих игроков в порядке `id`: встречные заявки и двойное согласие идут по очереди. Истёкшие вызовы удаляет таймер (`app.challenges.sweep-interval-ms`, 1 с). Приватность — `users.history_visibility` и `users.friend_requests`.
- Удаление аккаунта (`AccountService`, contract §3 `DELETE /me`): строка `users` остаётся безымянной (`deleted_at`, `is_guest`), потому что на неё ссылаются партии соперников; друзья, заявки, блокировки, вызовы, refresh-токены и партии с ИИ удаляются. Ещё не истёкшие access-токены отклоняет проверка в `JwtDecoder` (`SecurityConfig`).
- Личный канал (contract §4): `PlayerEvents` шлёт в `/topic/players/{id}`, подписаться может только сам игрок с аккаунтом. `OnlinePlayers` считает игрока «в сети», пока есть подписка на этот канал, и ещё `app.presence.offline-grace` (5 с) после неё. Тоже в памяти одного инстанса.
- Профиль (contract §3 «Профиль гостя»): `users.display_name` и `users.avatar` (номер монстра 1–20; открыт ли монстр у игрока, сервер пока не проверяет — CHE-224). `PATCH /me` разбирает тело вручную: неизвестное поле, `null` или неверный тип → `invalid_params`. Ник хранится без управляющих символов и обрезанным по краям, длина 1–16 в символах Unicode. `PlayerInfo` в партии и превью приглашения берёт ник и аватар из текущего профиля.
- Ограничение попыток (contract §3): счётчики в памяти, лимиты — `app.rate-limit.*`. Вход: неудачи по паре почта + адрес, по почте и по адресу; регистрация и гости — по адресу; заявки, вызовы и поиск — по игроку. При нескольких репликах у каждой свой счёт, рестарт обнуляет.
- `ws` — STOMP на `/ws`: `StompAuthInterceptor` проверяет JWT в `CONNECT`, пускает в топик только участников и принимает из `SEND` только сигнал активности `/app/games/{id}/activity` (остальные `SEND` молча отбрасываются, до брокера не доходят). `PresenceTracker` ведёт статусы `online`/`idle`/`offline` по сессиям и шлёт `presence` при каждом изменении и после каждой подписки; переход в `idle` — через `app.presence.idle-after` (по умолчанию 60 с) без активности. Heart-beat STOMP 10 с: оборванное соединение закрывается и игрок становится `offline`. Статус партию не заканчивает; реконнект — тот же токен, новая подписка, `GET /games/{id}`. Всё в памяти одного инстанса: при нескольких репликах нужен внешний брокер.
- `repository`, `domain` — Spring Data JPA, `ddl-auto=validate`.

Токены: access — JWT HS256 на 15 мин, `sub` = id пользователя, claim `guest`. Refresh — случайная строка на 30 дней, в БД лежит только SHA-256, при `/auth/refresh` старый сгорает.
