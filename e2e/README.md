# e2e и скриншоты (Playwright)

- `pnpm --filter @chess/e2e e2e` — e2e-сценарии из `tests/` (сам поднимает `next dev`, если не задан `BASE_URL`).
- `BASE_URL=http://localhost:3000 pnpm --filter @chess/e2e shots -- / /play` — скриншоты экранов в `e2e/screenshots/` для PR (1440×900 @2x; `VIEWPORT=1280x720` — другой размер, суффикс в имени файла).

Браузер: `pnpm --filter @chess/e2e exec playwright install chromium` (в облаке Claude уже установлен; если версия другая — `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome`).
Доска — DOM без WebGL (CHE-38), SwiftShader для неё не нужен.

**CI** (`.github/workflows/ci.yml`, job `e2e`): на каждый PR и push в `main` поднимает Postgres-сервис и сервер (`./gradlew bootJar`, профиль `local`, порт 8080), собирает веб с `NEXT_PUBLIC_API_URL=http://localhost:8080/api/v1` (`next build`) и гоняет `pnpm --filter @chess/e2e e2e` с `CI=1` и `E2E_API_URL` — Playwright сам поднимает `next start`, один ретрай, при падении отчёт и лог сервера в артефакте `e2e-report`.

**Сценарии:** `smoke.spec.ts` — главная с доской темы (64 клетки, 32 фигуры, без canvas) и drag-and-drop мышью на `/local`; `no-webgl.spec.ts` — Chromium с `--disable-webgl --disable-3d-apis`: на `/` и `/play/<id>` доска работает без сообщений об ошибке. API сервера для `/play/<id>` подменяется `page.route` по контракту, STOMP-сокет глушится `routeWebSocket`. `about.spec.ts` — ссылка «О проекте» (ищется по доступному имени) ведёт на `/about`, там ссылки на исходники Stockfish и stockfish.js и на `/engine/COPYING.txt`, который отвечает 200 с текстом GPL.
`online-clock.spec.ts` — онлайн-партия в двух контекстах против настоящего сервера (CHE-34): таймер 1+1, часы на плашках, обрыв у одного игрока (баннеры у обоих, пропущенный ход после возврата), обновление вкладки, меньше 30 с и флаг с карточкой «Итог партии» у обоих (CHE-57). Без `E2E_API_URL` пропускается. Запуск: сервер (`server/README.md`) + веб с `NEXT_PUBLIC_API_URL` на него, затем `E2E_API_URL=http://localhost:8080/api/v1 BASE_URL=http://localhost:3000 pnpm --filter @chess/e2e e2e online-clock` (~1 мин; `E2E_SHOTS=1` — скриншоты `screenshots/online-*.png`). CORS сервера должен пускать origin веба (`CORS_ALLOWED_ORIGINS`).

`account.spec.ts` — аккаунт против настоящего сервера (CHE-145): гость создаёт аккаунт по почте, вход с другого устройства с неверным и верным паролем, выход. Google не проверяется (нужен живой аккаунт), его серверная часть — в `GoogleAuthTest`.

`rated.spec.ts` — рейтинговая игра против настоящего сервера (CHE-202): два игрока находят друг друга, доигрывают до мата, рейтинг меняется у обоих, реванш тоже на рейтинг; без живого соперника приходит ИИ-игрок на тестовом движке; поиск в двух вкладках, перезагрузка и отмена; партия без ходов рейтинг не меняет; гость и выключенный режим. Сервер запускается с `RATED_ENABLED=true APP_RATED_AI_SEARCHMEAN=10s APP_RATED_AI_SEARCHDEVIATION=0s`.

**Полные партии M1 (CHE-35)** — ходы кликами по доске (`tests/board2d.ts`: клетки `data-square`, «фигура — цель»). Флаги без WebGL остались с времён 3D-сцены и ничему не мешают.
- `ai.spec.ts` — «Против ИИ»: мат в один ход из подложенного сохранения `chess.ai` (движок не угадываем) с итогом «Победа! Мат»; партия белыми с ответами Stockfish, перезагрузка и сдача; за чёрных ИИ ходит первым, доска развёрнута; предходы (CHE-63) против «Архимага» — включены через `chess.settings`, предход g1→f3 кликами и перетаскиванием сразу играется после ответа ИИ, нелегальный (a2→b3) тихо сбрасывается, ПКМ снимает предход. Ответ движка (`bestmove` из воркера) придерживается на 1,5 с обёрткой `Worker` в `addInitScript`, чтобы окно «ИИ думает…» не зависело от скорости машины; ход выбирает настоящий Stockfish.
- `local.spec.ts` — «Вдвоём»: детский мат 5+0 с часами, перезагрузкой посреди партии и итогом «Победа чёрных — мат»; без лимита — сдача и ничья по согласию.
- `E2E_SHOTS=1` — финальные позиции в `screenshots/ai-mate.png`, `screenshots/local-mate.png`.
- Только один файл: `pnpm --filter @chess/e2e e2e ai` (без `--`: с ним pnpm передаёт `--` в Playwright, и фильтр не срабатывает).
