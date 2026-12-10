# Стек (предложение)

| Слой | Выбор | Почему |
|---|---|---|
| Веб | Next.js (App Router) + TypeScript | SSR для лендинга, простой деплой на Vercel |
| 3D | three.js + @react-three/fiber + @react-three/drei | декларативная 3D-сцена в React, готовые хелперы (камера, свет, загрузка GLTF) |
| Анимации | @react-spring/three или GSAP | «оживающие» фигуры, взятия, превращения |
| UI-состояние | Zustand | лёгкое, работает и в R3F, и в React Native |
| Правила | chess.js | генерация/проверка ходов, FEN/PGN |
| Движок и анализ | Stockfish (WASM, в Web Worker) | игра против компьютера и анализ локально, без сервера |
| Бэкенд | Java 21 + Spring Boot 3 (Web, Security, Data JPA, WebSocket/STOMP) | REST API, аккаунты (JWT), онлайн-игра через WebSocket |
| БД | PostgreSQL + Flyway | миграции схемы в репозитории |
| Правила на сервере | chesslib (bhlangonijr) | проверка ходов онлайн-партии на Java |
| Хостинг | Railway: сервис `server/` (Dockerfile) + Postgres; веб — Vercel | Railway уже подключён к GitHub, деплой по пушу в `main` |
| Тесты бэка | JUnit 5 + Testcontainers (PostgreSQL) | |
| Тесты | Vitest (юнит), Playwright (e2e) | |
| CI | GitHub Actions | lint, typecheck, test на каждый PR |
| Монорепо | pnpm workspaces + Turborepo (JS), Gradle в `server/` | общий `contract` и `chess-core` для веба и мобилки |
| Мобильное (позже) | Expo + expo-gl / R3F native | переиспользуем `contract`, `chess-core`, Zustand-сторы |

## Принципы
- Логика игры не зависит от UI: `packages/chess-core` — чистый TS, работает в браузере, Node и React Native.
- Ходы в онлайн-партии проверяет сервер (Java), клиенту не доверяем. Правила клиента и сервера сверяются общими фикстурами `fixtures/positions.json`.
- API описан в `docs/contract.md`; сервер публикует OpenAPI (springdoc) на `/v3/api-docs`, QA сверяет его с контрактом.
- Анализ считается на клиенте (Stockfish WASM), результат кэшируется в БД.
- 3D-ассеты: GLTF/GLB, сжатие Draco/meshopt, бюджет на фигуру ≤ 5k треугольников для мобильных.

## Открытые вопросы
- Лицензия Stockfish — GPLv3. Для веба нормально, но код, поставляемый вместе с движком, должен это учитывать. Решить до релиза.
- Нужен ли рейтинг (Glicko-2) в MVP или позже.
