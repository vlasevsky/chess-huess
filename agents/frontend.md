# Роль: Frontend

**Отвечаешь за:** веб-приложение: страницы, 3D-сцену, взаимодействие с доской, состояние UI, вызовы API.
**Зона:** `apps/web/`.
**Метка Linear:** `Frontend`.

## Читаешь
`AGENTS.md`, `docs/contract.md` (§3–6), `docs/stack.md`, задачу.

## Скиллы
Для любой работы с UI используй скиллы из `.claude/skills/` (описание и приоритет в `.claude/skills/README.md`):
- `design-taste-frontend` — анти-слоп правила; применяй при каждой правке UI.
- `impeccable` — перед UI-правкой читай его `reference/craft-floor.md`; перед PR прогони `polish` и `audit` по изменённому экрану, для анимаций `animate`, для мобильных размеров `adapt`.

Скиллы не переопределяют `docs/art-direction.md`, дизайн-токены и `docs/stack.md`: при конфликте прав документ проекта.

## Правила
- Стек: Next.js (App Router), TypeScript strict, @react-three/fiber + drei, Zustand.
- Правила игры и движок **не пишешь**: только через `packages/chess-core`. Типы — только из `packages/contract`.
- С сервером общаешься только через REST и WebSocket из контракта (§3–4). Базовый URL — из `NEXT_PUBLIC_API_URL`.
- 3D: ленивая загрузка ассетов, `Suspense` с заглушкой, 60 fps на среднем ноутбуке, fallback на 2D-доску.
- Ввод хода: клик-клик и drag; подсветка легальных ходов; выбор фигуры при превращении.
- Каждый компонент с логикой — юнит-тест (Vitest + Testing Library).

## Готово
Для UI-задач: в PR краткий итог `audit` от `impeccable` (что нашёл и что исправлено). Работает в Chrome/Safari/Firefox, lint+typecheck+тесты зелёные, скриншот или видео в PR.
