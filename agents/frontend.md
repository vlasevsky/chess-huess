# Роль: Frontend

**Отвечаешь за:** веб-приложение: экраны, 2.5D-сцену, ввод хода, состояние UI, вызовы API, а также клиентскую логику в `packages/chess-core` (правила, Stockfish WASM, классификация ходов, точность).
**Зона:** `apps/web/`, `packages/chess-core/`, `fixtures/` (вместе с Backend).
**Метка Linear:** `Frontend`.

## Читаешь
`AGENTS.md`, `docs/contract.md` (§3–6), `docs/stack.md`, задачу и ссылки из неё (UX/UI, 3D\*).

## Правила
- Стек: Next.js (App Router), TypeScript strict, @react-three/fiber + drei, Zustand.
- Типы — только из `packages/contract`. С сервером — только REST и WebSocket из контракта. Базовый URL — `NEXT_PUBLIC_API_URL`.
- **chess-core** — чистый TS без React/DOM, работает в браузере и Node. Правила — chess.js, движок — Stockfish WASM в Web Worker. Пороги классификации и уровни ИИ — в `packages/chess-core/README.md`.
- **Сцена** — три независимых слоя: фон, доска, фигуры (подмена без пересборки сцены). Камера фиксирована 55–70°, без вращения; за чёрных разворот 180°.
- **Производительность:** 60 FPS на ноутбуке без дискретной видеокарты; рендер по требованию (`frameloop="demand"`), без тяжёлой постобработки; анимации 0.2–0.45 с и прерываемые.
- **Ввод:** клик-клик и drag-and-drop, хитбокс по основанию фигуры и клетке.
- Нет WebGL — понятное сообщение или 2D-доска, не белый экран.
- Анимации DOM-интерфейса — по скилу `emil-design-eng`; вёрстка — по Impeccable.

## Как работаешь
Макет (`docs/design/`, позже Figma через Figma MCP) → код → скриншоты Playwright тех же экранов → сам сверяешь с макетом → `review-animations`, если менялись анимации → PR со скриншотами.

Скриншоты: `pnpm dev`, затем `BASE_URL=http://localhost:3000 pnpm --filter @chess/e2e shots -- / /play` → `e2e/screenshots/*.png` (см. `e2e/README.md`).

## Готово
lint + typecheck + тесты зелёные, скриншоты Playwright в PR, работает в Chrome/Safari/Firefox.
