# Стек v1.0

Платформа v1.0 — десктопный веб (вьюпорт от 1280×720 до 4K). Мобильный веб и приложение — после v1.1.

| Слой | Выбор | Почему |
|---|---|---|
| Веб | Next.js (App Router) + TypeScript strict | деплой на Vercel, превью на каждый PR |
| Доска | DOM + CSS (2D, вид сверху) | решение Бориса 2026-12-17 (CHE-38): 3D пока нет, фигуры плоские cburnett; three.js/R3F удалены |
| Анимации доски | CSS-переходы `transform`/`opacity` (`components/board/game/motion.ts`) | на композиторе, без цикла отрисовки; короткие (0.2–0.45 с) и прерываемые |
| Анимации UI | CSS / Motion по скилу `emil-design-eng` | кнопки, панели, бейджи оценок |
| Состояние UI | Zustand | простые сторы без провайдеров |
| Правила | chess.js (`packages/chess-core`) | ходы, FEN/PGN, конец партии |
| Бот и анализ | Stockfish WASM в Web Worker (npm `stockfish`, lite-сборка) | 0 ₽ на сервер, считает браузер игрока |
| Бэкенд | Java 21 + Spring Boot 3 (Web, Security, Data JPA, WebSocket/STOMP) | онлайн-партии, проверка ходов, часы, реконнект |
| Правила на сервере | chesslib | античит; синхронизация с TS через `fixtures/positions.json` |
| БД | PostgreSQL + Flyway | |
| Хостинг | Vercel (веб), Railway (сервер + Postgres) | деплой по пушу в `main` |
| Тесты | Vitest, JUnit 5 + Testcontainers, Playwright (e2e и скриншоты) | |
| CI | GitHub Actions: lint, typecheck, test, build | |
| Монорепо | pnpm workspaces + Turborepo, Gradle в `server/` | |
| Дизайн | HTML-прототипы в `docs/design/` + скриншоты Playwright; Figma + Figma MCP позже | см. `docs/process.md` |

## Бюджеты (2D-тема «Зал Мастера», `docs/design/theme-master-hall.md`)
- Арт темы (текстуры, рамки 9-slice, портреты, аватарки) — WebP: фон ≤ 2048², текстуры ≤ 1024², портреты и аватарки `256×256`; общий вес темы ≤ 1.5 МБ.
- Скины Инвентаря (`assets/skins/`, грузятся только при выборе или открытии Инвентаря): доска целиком — WebP `1536×1536`, фон — WebP `1920×1080` ≤ 350 КБ, фигуры — PNG `256×256` с прозрачным фоном, рядом `face/` — заплатки лица под векторные эмоции (`components/board/ArtFace.tsx`).
- Фигуры — по файлу на фигуру (`{w,b}{K,Q,R,B,N,P}.{webp|svg}`): набор `master-hall` — WebP `256×256` с прозрачным фоном, `cburnett` — SVG. Бейджи классов ходов — SVG.
- Первая отрисовка доски за 1–2 с.
- 60 FPS на ноутбуке без дискретной видеокарты: фигуры и VFX доски анимируют только `transform` и `opacity`; на доске в покое ничего не анимируется.
- Без WebGL, canvas и 3D-библиотек: доска работает в браузере с выключенным WebGL (e2e `no-webgl`).

## Принципы
- Логика игры не зависит от UI: `chess-core` — чистый TS.
- Онлайн-ходы проверяет сервер, клиенту не доверяем.
- Анализ и бот — только на клиенте, без платных API и LLM.
- Доска подчиняется состоянию `chess-core`/сервера; при реконнекте сразу рисуется актуальный FEN.

## Лицензия Stockfish (GPLv3)

Решение (CHE-24): движок — отдельная программа рядом с приложением, а не часть бандла.

- Stockfish.js 19 (npm `stockfish`, lite single-threaded) лежит в `apps/web/public/engine/` как есть: `stockfish-19-lite-single.js`, `.wasm` и текст лицензии `COPYING.txt`. Файлы копируются из npm-пакета при `dev`/`build`, в git их нет, мы их не меняем.
- Наш код (`packages/chess-core`) не импортирует движок, а запускает его в Web Worker по URL и общается текстовым протоколом UCI через `postMessage`. Это взаимодействие двух отдельных программ, а не линковка, поэтому GPLv3 распространяется только на файлы движка, а не на код приложения.
- Обязательства при раздаче этих файлов: рядом лежит `COPYING.txt`; в «О проекте» (`/about`) строка «Шахматный движок: Stockfish (GPLv3)» со ссылками на исходники github.com/nmrugg/stockfish.js и github.com/official-stockfish/Stockfish на теге версии (`apps/web/src/features/about/engineLicense.ts`, версию сверяет тест).
- В Node (тесты) движок так же запускается отдельным процессом (`@chess/chess-core/node`).
- Не делать: импортировать файл движка в бандл, патчить его, отдавать без текста лицензии.

## Открытые вопросы
- ~~Ссылка на исходники Stockfish в «О проекте»~~ — сделано в CHE-47, `/about`.
