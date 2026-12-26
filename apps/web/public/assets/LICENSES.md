# Лицензии ассетов

| Путь | Источник | Автор | Лицензия |
|---|---|---|---|
| `brand/**`, `src/app/favicon.ico`, `src/app/apple-icon.png` | Логотип ChessBerry из вложений Linear CHE-241 (2026-12-24): простая ягода с конём (иконки) и детальная с короной (`logo-v1.webp`, `og-v2.jpg`). Фон вырезан, размеры собраны кодом; исходники `art/brand-src/`. Надпись на `og-v2.jpg` — шрифт Rubik, SIL Open Font License 1.1 | Команда ChessBerry | Собственные ассеты проекта |
| `theme/master-hall/*.webp` | Сгенерировано командой в Google Gemini (Nano Banana), 2026-12-17; исходники в общей папке проекта `art/v1-draft/` | Команда ChessBerry | Собственные ассеты проекта |
| `theme/master-hall/bg-sky.webp`, `skins/bg-light.png` | Картинка из вложения Linear CHE-170 (2026-12-22), превью — её фрагмент | Команда ChessBerry | Собственные ассеты проекта |
| `skins/boards/**`, `skins/pieces/**` и их превью | Вырезаны из арта команды во вложениях Linear CHE-172 (2026-12-22); исходники в общей папке проекта `art/skins-v2-src/`. Стеклянный шар коня «Пришельцев» дорисован кодом | Команда ChessBerry | Собственные ассеты проекта |
| `skins/board-base.svg`, `skins/pieces-base.svg` | Превью базовых скинов (CHE-208): векторные доска (`.cb` в `globals.css`) и фигуры (`MonsterPiece`) самой игры | Команда ChessBerry | Собственные ассеты проекта |
| `theme/daily/**` | Вырезаны из макета команды во вложениях Linear CHE-174 и CHE-179 (2026-12-22); исходники `art/skins-v2-src/daily-bonus.png` и `daily-bonus-v2.jpg` | Команда ChessBerry | Собственные ассеты проекта |
| `theme/shop/**` | Вырезаны из макета команды во вложении Linear CHE-212 (2026-12-23); исходник и скрипт в общей папке проекта `art/shop-v2-src/` | Команда ChessBerry | Собственные ассеты проекта |
| `theme/share/crown.svg` | Корона победителя на карточке итогов (CHE-233), нарисована кодом | Команда ChessBerry | Собственные ассеты проекта |
| `theme/quests/**` | Вырезаны из макета команды во вложении Linear CHE-213 (2026-12-23); исходник и скрипт в общей папке проекта `art/quests-src/` | Команда ChessBerry | Собственные ассеты проекта |
| `theme/states/*.webp` | Шесть иллюстраций состояний 512×512 (CHE-270): вырезаны из листа 1536×1024 во вложении Linear CHE-270 | Команда ChessBerry | Собственные ассеты проекта |
| `theme/monsters/icon-task-day.webp` | Вырезана из арта команды во вложении Linear CHE-214 (2026-12-23), без рамки и надписи | Команда ChessBerry | Собственные ассеты проекта |
| `theme/monsters/surrender-pawn.webp` | Арт команды для CHE-267 (пешка с флагом), превью из Linear; уменьшена, случайные точки фона убраны. Исходник `art/states-src/` в общей папке проекта | Команда ChessBerry | Собственные ассеты проекта |
| `theme/monsters/surrender-green.webp`, `theme/monsters/surrender-blue.webp` | Вырезаны из прежнего арта окна «Сдаться?» (CHE-163) без ленты и надписей; левый рог зелёного и ровная кромка дорисованы кодом. Исходник и скрипт `art/states-src/` | Команда ChessBerry | Собственные ассеты проекта |
| `theme/monsters/header-blank-v1.webp`, `theme/daily/ribbon-blank-v1.webp` | Прежние ленты окон «Инвентарь» и «Ежедневный бонус» без надписей (CHE-276): буквы закрашены кодом по цвету ленты, слова рисует `ModalRibbon.tsx` | Команда ChessBerry | Собственные ассеты проекта |
| `avatars/monsters/**` | Монстры из `theme/album/` без рамки и номера (CHE-181) | Команда ChessBerry | Собственные ассеты проекта |
| `theme/album/**` | Вырезаны из макетов команды во вложениях Linear CHE-171 (2026-12-22); исходники `art/skins-v2-src/album-*` | Команда ChessBerry | Собственные ассеты проекта |
| `theme/album/reward-*.webp` | Значки наград на полосе альбома (CHE-211): собраны кодом из арта проекта (`brain-icon.png`, фон «Альбом», фигуры «Монстры альбома»), доска нарисована кодом в цветах скина «Наклейки» | Команда ChessBerry | Собственные ассеты проекта |
| `skins/boards/stickers.webp`, `skins/pieces/album/**`, `skins/backgrounds/album.webp` и их превью | Вырезаны из арта команды во вложениях Linear CHE-207 (2026-12-22); исходники в общей папке проекта `art/skins-album-src/` | Команда ChessBerry | Собственные ассеты проекта |
| `skins/backgrounds/**` и их превью | Арт команды из вложений Linear CHE-166 (2026-12-22); исходники в общей папке проекта `art/skins-src/` | Команда ChessBerry | Собственные ассеты проекта |
| `pieces/cburnett/*.svg` | [lichess-org/lila `public/piece/cburnett`](https://github.com/lichess-org/lila/tree/master/public/piece/cburnett), оригинал — Wikimedia Commons (Chess_*45.svg) | [Colin M.L. Burnett](https://en.wikipedia.org/wiki/User:Cburnett) | GPLv2+ (lila). На Wikimedia Commons те же файлы под тройной лицензией GFDL / BSD / GPL — берём BSD |

Перед релизом v1.0 сверить лицензию сета cburnett на странице файла Wikimedia Commons (из песочницы Commons недоступен) и указать автора на странице `/about`.
