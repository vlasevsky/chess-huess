# Роль: Frontend

**Отвечаешь за:** веб-приложение: экраны, 2D-доску, ввод хода, состояние UI, вызовы API, а также клиентскую логику в `packages/chess-core` (правила, Stockfish WASM, классификация ходов, точность).
**Зона:** `apps/web/`, `packages/chess-core/`, `fixtures/` (вместе с Backend).
**Метка Linear:** `Frontend`.

## Читаешь
`AGENTS.md`, `docs/contract.md` (§3–5), `docs/stack.md`, задачу и ссылки из неё (UX/UI, `docs/design/`, тема `docs/design/theme-master-hall.md`).

## Правила
- Стек: Next.js (App Router), TypeScript strict, Zustand. Доска — DOM + CSS, без WebGL и 3D-библиотек (решение Бориса 2026-12-17, CHE-38).
- Типы — только из `packages/contract`. С сервером — только REST и WebSocket из контракта. Базовый URL — `NEXT_PUBLIC_API_URL`.
- **chess-core** — чистый TS без React/DOM, работает в браузере и Node. Правила — chess.js, движок — Stockfish WASM в Web Worker. Пороги классификации и уровни ИИ — в `packages/chess-core/README.md`.
- **Доска** — три независимых слоя: фон, доска (рамка, клетки, координаты), фигуры (`components/board/theme.ts`, подмена слоя на лету без пересоздания позиции и ввода). Вид сверху, без камеры и наклона; ориентация — проп `orientation` (за чёрных доска развёрнута на 180°, координаты рисуются кодом). Доска только рисует состояние и отдаёт ввод, правил не знает.
- **Стили** — `apps/web/src/app/globals.css` на токенах `apps/web/src/styles/tokens.css` (токены ведёт UX/UI). Новый цвет, размер или тайминг — токен, а не литерал в CSS.
- **Производительность:** 60 FPS на ноутбуке без дискретной видеокарты. Анимации доски — CSS-переходы `transform`/`opacity` на композиторе, без цикла отрисовки: на доске в покое ничего не анимируется. Ходы и VFX 0.2–0.45 с и прерываемые (тайминги — `components/board/game/motion.ts`); `prefers-reduced-motion` — без перелётов.
- **Ввод:** клик-клик и drag-and-drop по клетке (один путь через `boardStore.onSquare`), клавиатура — Tab по клеткам, Enter/пробел = клик.
- Анимации DOM-интерфейса — по скилу `emil-design-eng`; вёрстка — по Impeccable.

## Как работаешь
Макет (`docs/design/`, позже Figma через Figma MCP) → код → скриншоты Playwright тех же экранов → сам сверяешь с макетом → `review-animations`, если менялись анимации → PR со скриншотами.

Скриншоты: `pnpm dev`, затем `BASE_URL=http://localhost:3000 pnpm --filter @chess/e2e shots -- / /play` → `e2e/screenshots/*.png` (см. `e2e/README.md`).

## Готово
lint + typecheck + тесты зелёные, скриншоты Playwright в PR, работает в Chrome/Safari/Firefox.
