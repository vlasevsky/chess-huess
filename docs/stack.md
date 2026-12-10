# Стек (предложение)

| Слой | Выбор | Почему |
|---|---|---|
| Веб | Next.js (App Router) + TypeScript | SSR для лендинга, простой деплой на Vercel |
| 3D | three.js + @react-three/fiber + @react-three/drei | декларативная 3D-сцена в React, готовые хелперы (камера, свет, загрузка GLTF) |
| Анимации | @react-spring/three или GSAP | «оживающие» фигуры, взятия, превращения |
| UI-состояние | Zustand | лёгкое, работает и в R3F, и в React Native |
| Правила | chess.js | генерация/проверка ходов, FEN/PGN |
| Движок и анализ | Stockfish (WASM, в Web Worker) | игра против компьютера и анализ локально, без сервера |
| Бэкенд | Supabase: Postgres, Auth, Realtime, Edge Functions | аккаунты, хранение партий, онлайн-игра через Realtime |
| Тесты | Vitest (юнит), Playwright (e2e) | |
| CI | GitHub Actions | lint, typecheck, test на каждый PR |
| Монорепо | pnpm workspaces + Turborepo | общий `contract` и `chess-core` для веба и мобилки |
| Мобильное (позже) | Expo + expo-gl / R3F native | переиспользуем `contract`, `chess-core`, Zustand-сторы |

## Принципы
- Логика игры не зависит от UI: `packages/chess-core` — чистый TS, работает в браузере, Node и React Native.
- Ходы в онлайн-партии проверяет сервер (Edge Function), клиенту не доверяем.
- Анализ считается на клиенте (Stockfish WASM), результат кэшируется в БД.
- 3D-ассеты: GLTF/GLB, сжатие Draco/meshopt, бюджет на фигуру ≤ 5k треугольников для мобильных.

## Открытые вопросы
- Лицензия Stockfish — GPLv3. Для веба нормально, но код, поставляемый вместе с движком, должен это учитывать. Решить до релиза.
- Нужен ли рейтинг (Glicko-2) в MVP или позже.
