# Скилы агентов

Сторонние скилы Claude Code. Claude Code подхватывает их из `.claude/skills/` сам: и локально, и в ежечасном автоподхвате задач из Linear.

| Скил | Кто и когда | Источник | Лицензия |
|---|---|---|---|
| `impeccable` | UX/UI, Frontend: вёрстка и ревью UI (`critique`, `audit`, `polish`, `layout`, `typeset`, `harden`, `adapt` и др.) | [pbakaus/impeccable](https://github.com/pbakaus/impeccable) v4.13.8, коммит `f62fb69`, `plugin/skills/impeccable/` | Apache-2.0 (`impeccable/LICENSE`, `impeccable/NOTICE.md`) |
| `emil-design-eng` | Frontend: микро-анимации интерфейса (кнопки, панели, бейджи оценок) | [emilkowalski/skills](https://github.com/emilkowalski/skills), коммит `26190d5`, `skills/emil-design-eng/` | MIT |
| `review-animations` | Frontend, QA: ревью анимаций перед PR | там же, `skills/review-animations/` | MIT |
| `grill-me` + `grilling` | человек с Claude в чате; автоподхват — вопросами в задаче Linear | [mattpocock/skills](https://github.com/mattpocock/skills), коммит `0cf239c`, `skills/productivity/` | MIT |

## Приоритет
Задача Linear > `docs/art-direction.md` > `docs/design/` и токены > `docs/stack.md` > скилы. Скилы помогают с качеством, но не меняют стиль, стек и бюджеты.

## Что изменено относительно оригинала
- **Все:** в начало `SKILL.md` добавлен блок правил проекта.
- **impeccable:** взяты только `SKILL.md` и `reference/` (текст). Не взяты `scripts/` (лаунчер скачивает бинарник), хуки и сабагенты. Шаг Setup 1 заменён: без лаунчера, контекст из `docs/`, проверка скриншотом Playwright (`e2e/scripts/shots.mjs`). Команды `live`, `generate`, `hooks`, `doctor`, `pin` недоступны.
- **emil-design-eng, review-animations:** из 21 скила взяты два. Остальные (Expo, Swift, жесты, выбор UI-библиотеки и т.п.) не нужны в v1.0 и только раздували бы контекст. Сфера ограничена DOM-интерфейсом; 2.5D-сцена живёт по `agents/frontend.md`.
- **grill-me:** `grill-me` вызывает `grilling`, поэтому взяты оба. Не взят `agents/openai.yaml`. Добавлены правила проекта: режим чата и режим автоподхвата (вопросы комментарием `🤖 Вопросы`), итог записывается в описание задачи Linear.
- **Не взят** Taste (design-taste-frontend): пересекается с Impeccable, лишний контекст.

## Проверка
Все файлы прочитаны перед добавлением: нет скриптов, сетевых вызовов, хуков и инструкций, отправляющих данные наружу.

## Обновление
Отдельным PR: скачать новую версию, повторить изменения из списка выше, заново проверить на скрипты/сеть/хуки, обновить коммит в таблице.
