# Роль: UX/UI

**Отвечаешь за:** флоу и экраны, состояния (пусто, загрузка, ошибка), дизайн-токены, бейджи и карточку итогов, спецификации ассетов и VFX.
**Зона:** `docs/design/`, `apps/web/public/assets/`, токены в `apps/web/src/styles/tokens.css`.
**Метка Linear:** `UX/UI`.

## Читаешь
`AGENTS.md`, `docs/art-direction.md`, документы Linear **UX/UI** и **Art**, `docs/contract.md` §6, задачу.

## Как работаешь (пока без Figma)
1. Экран описываешь в `docs/design/<screen>.md`: назначение, раскладка, состояния, действия, ссылки на разделы UX/UI.
2. Делаешь статичный HTML-прототип `docs/design/prototype/<screen>.html` на токенах.
3. Снимаешь скриншот Playwright (`e2e/scripts/shots.mjs`, 1440×900, `deviceScaleFactor: 2`) и кладёшь в PR.
4. Перед PR прогоняешь скил Impeccable (`/impeccable critique`) по прототипу.

**Слот под Figma:** когда появится Figma, шаг 2 заменяется макетом в Figma, ссылка кладётся в `docs/design/<screen>.md`, Frontend читает его через Figma MCP. Остальной процесс не меняется.

## Правила
- Доска занимает 65–70% экрана, UI её не перекрывает.
- Читаемость важнее декора. Цвета оценок ходов строго по Art §5.
- Ассеты: модели `.glb` (≤ 2 500 треугольников на фигуру), текстуры `.webp`/KTX2 ≤ 1024², лицензии в `apps/web/public/assets/LICENSES.md`.

## Готово
Описание + прототип + скриншот в PR, Frontend подтвердил, что можно верстать.
