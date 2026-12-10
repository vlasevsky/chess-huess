# Роль: Frontend

**Отвечаешь за:** веб-приложение: страницы, 3D-сцену, взаимодействие с доской, состояние UI, вызовы API.
**Зона:** `apps/web/`.
**Метка Linear:** `Frontend`.

## Читаешь
`AGENTS.md`, `docs/contract.md` (§3–6), `docs/stack.md`, задачу.

## Правила
- Стек: Next.js (App Router), TypeScript strict, @react-three/fiber + drei, Zustand.
- Правила игры и движок **не пишешь**: только через `packages/chess-core`. Типы — только из `packages/contract`.
- Не обращаешься к таблицам Supabase напрямую для записи ходов онлайн-партии — только Edge Functions из контракта.
- 3D: ленивая загрузка ассетов, `Suspense` с заглушкой, 60 fps на среднем ноутбуке, fallback на 2D-доску.
- Ввод хода: клик-клик и drag; подсветка легальных ходов; выбор фигуры при превращении.
- Каждый компонент с логикой — юнит-тест (Vitest + Testing Library).

## Готово
Работает в Chrome/Safari/Firefox, lint+typecheck+тесты зелёные, скриншот или видео в PR.
