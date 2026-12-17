# e2e и скриншоты (Playwright)

- `pnpm --filter @chess/e2e e2e` — e2e-сценарии из `tests/` (сам поднимает `next dev`, если не задан `BASE_URL`).
- `BASE_URL=http://localhost:3000 pnpm --filter @chess/e2e shots -- / /play` — скриншоты экранов в `e2e/screenshots/` для PR.

Браузер: `pnpm --filter @chess/e2e exec playwright install chromium` (в облаке Claude уже установлен; если версия другая — `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome`).
WebGL в headless идёт через SwiftShader: медленно (~2 fps), для проверки анимаций временно замедляй часы сцены.

**CI** (`.github/workflows/ci.yml`, job `e2e`): на каждый PR и push в `main` собирает веб (`next build`) и гоняет `pnpm --filter @chess/e2e e2e` с `CI=1` — Playwright сам поднимает `next start`, один ретрай, при падении отчёт в артефакте `e2e-report`. Сервер для smoke не нужен.

**Сценарии:** `smoke.spec.ts` — главная с 3D-сценой; `no-webgl.spec.ts` — Chromium с `--disable-webgl --disable-3d-apis`: на `/` и `/play/<id>` alert «3D-сцена недоступна» и 64 клетки 2D-доски. API сервера для `/play/<id>` подменяется `page.route` по контракту, STOMP-сокет глушится `routeWebSocket`. `about.spec.ts` — ссылка «О проекте» (ищется по доступному имени) ведёт на `/about`, там ссылки на исходники Stockfish и stockfish.js и на `/engine/COPYING.txt`, который отвечает 200 с текстом GPL.
