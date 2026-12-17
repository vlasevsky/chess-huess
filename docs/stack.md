# Стек v1.0

Платформа v1.0 — десктопный веб (вьюпорт от 1280×720 до 4K). Мобильный веб и приложение — после v1.1.

| Слой | Выбор | Почему |
|---|---|---|
| Веб | Next.js (App Router) + TypeScript strict | деплой на Vercel, превью на каждый PR |
| 2.5D-сцена | three.js + @react-three/fiber + drei | вариант А из документа 3D\*: уже работает в репо, low-poly модели под фиксированной камерой |
| Анимации сцены | собственные твины в `useFrame` | короткие (0.2–0.45 с) и прерываемые |
| Анимации UI | CSS / Motion по скилу `emil-design-eng` | кнопки, панели, бейджи оценок |
| Состояние UI | Zustand | работает и в R3F, и в React |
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

## Бюджеты (из 3D\*)
- Фигура: 1 000–2 500 треугольников, сцена до 50–70k.
- Модели `.glb` со сжатием Draco/Meshopt; текстуры `.webp`/KTX2 ≤ 1024² (фон ≤ 2048²).
- Свет: 1 направленный + ambient; тени запечённые или контактные, без real-time shadow maps.
- Базовый сет (фон + доска + фигуры) ≤ 5–8 МБ, первая отрисовка доски за 1–2 с.
- Рендер по требованию: в покое GPU не грузится.
- Нет WebGL — сообщение или 2D-доска.

## Принципы
- Логика игры не зависит от UI: `chess-core` — чистый TS.
- Онлайн-ходы проверяет сервер, клиенту не доверяем.
- Анализ и бот — только на клиенте, без платных API и LLM.
- Сцена подчиняется состоянию `chess-core`/сервера; при реконнекте сразу рисуется актуальный FEN.

## Лицензия Stockfish (GPLv3)

Решение (CHE-24): движок — отдельная программа рядом с приложением, а не часть бандла.

- Stockfish.js 19 (npm `stockfish`, lite single-threaded) лежит в `apps/web/public/engine/` как есть: `stockfish-19-lite-single.js`, `.wasm` и текст лицензии `COPYING.txt`. Файлы копируются из npm-пакета при `dev`/`build`, в git их нет, мы их не меняем.
- Наш код (`packages/chess-core`) не импортирует движок, а запускает его в Web Worker по URL и общается текстовым протоколом UCI через `postMessage`. Это взаимодействие двух отдельных программ, а не линковка, поэтому GPLv3 распространяется только на файлы движка, а не на код приложения.
- Обязательства при раздаче этих файлов: рядом лежит `COPYING.txt`; в «О проекте» (`/about`) строка «Шахматный движок: Stockfish (GPLv3)» со ссылками на исходники github.com/nmrugg/stockfish.js и github.com/official-stockfish/Stockfish на теге версии (`apps/web/src/features/about/engineLicense.ts`, версию сверяет тест).
- В Node (тесты) движок так же запускается отдельным процессом (`@chess/chess-core/node`).
- Не делать: импортировать файл движка в бандл, патчить его, отдавать без текста лицензии.

## Открытые вопросы
- ~~Ссылка на исходники Stockfish в «О проекте»~~ — сделано в CHE-47, `/about`.
