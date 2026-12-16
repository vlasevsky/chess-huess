# e2e и скриншоты (Playwright)

- `pnpm --filter @chess/e2e e2e` — e2e-сценарии из `tests/` (сам поднимает `next dev`, если не задан `BASE_URL`).
- `BASE_URL=http://localhost:3000 pnpm --filter @chess/e2e shots -- / /play` — скриншоты экранов в `e2e/screenshots/` для PR.

Браузер: `pnpm --filter @chess/e2e exec playwright install chromium` (в облаке Claude уже установлен; если версия другая — `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome`).
WebGL в headless идёт через SwiftShader: медленно (~2 fps), для проверки анимаций временно замедляй часы сцены.
