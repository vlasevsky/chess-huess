# Дизайн-скиллы

Сторонние скиллы Claude Code, которые подхватывают все агенты в этом репо (локально и в автоподхвате задач из Linear). Claude Code загружает их из `.claude/skills/` автоматически.

| Скилл | Когда | Источник | Лицензия |
|---|---|---|---|
| `impeccable` | дизайн, ревью и полировка UI: `critique`, `audit`, `polish`, `layout`, `typeset`, `animate`, `harden`, `adapt` и др. | [pbakaus/impeccable](https://github.com/pbakaus/impeccable) v4.13.8, коммит `f62fb69`, папка `plugin/skills/impeccable/` | Apache-2.0 (`impeccable/LICENSE`, `impeccable/NOTICE.md`) |
| `design-taste-frontend` | анти-«AI-слоп» правила при вёрстке и анимации любого экрана | [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill), тег `archive/taste-skill-v1.9`, файл `skills/taste-skill-v1/SKILL.md` | MIT (`design-taste-frontend/LICENSE`) |

## Приоритет
Задача Linear > `docs/art-direction.md` > `docs/design/` и дизайн-токены > `docs/stack.md` > скиллы. Скиллы помогают с качеством, но не меняют стиль «магических шахмат», стек и бюджеты.

## Что изменено относительно оригинала
- **impeccable:** взяты только `SKILL.md` и `reference/` (текст). Не взяты `scripts/` (лаунчер скачивает бинарник с GitHub Releases), хуки плагина и сабагенты. В `SKILL.md` добавлен блок правил проекта, шаг Setup 1 заменён: без лаунчера, контекст из `docs/`, проверка через скриншот Playwright. Команды `live`, `generate`, `hooks`, `doctor`, `pin` недоступны.
- **design-taste-frontend:** взята оригинальная v1 (один текстовый файл). Текущая v2.5 не взята: 40 МБ ассетов, Node-скрипты и Stop-хук, заточена под маркетинговые сайты. Заменён frontmatter (имя, описание), добавлен блок правил проекта: какие разделы применять, какие игнорировать (Tailwind/Framer/шрифты/Bento/внешние картинки).

## Проверка
Оба скилла прочитаны целиком перед добавлением: нет скриптов, сетевых вызовов, хуков и инструкций, отправляющих данные наружу.

## Обновление
Обновлять отдельным PR: скачать новую версию, повторить изменения из списка выше, заново проверить на скрипты/сеть/хуки, обновить версию и коммит в таблице.
