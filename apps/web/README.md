# @chess/web

Next.js (App Router) + @react-three/fiber. Зона роли Frontend.

```bash
pnpm install          # из корня репозитория
pnpm dev              # http://localhost:3000
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

Переменные: скопируй `.env.example` в `.env.local` (`NEXT_PUBLIC_API_URL`).

Деплой — Vercel (Root Directory `apps/web`), см. [docs/deploy.md](../../docs/deploy.md).

- `src/app/` — страницы.
- `src/components/scene/` — 3D-сцена. Грузится лениво без SSR (`SceneLoader`), пока грузится — `SceneFallback`.
- `public/engine/` — Stockfish (GPLv3) для `createEngine()` из `@chess/chess-core`. Не в git: копируется из npm-пакета `stockfish` командой `pnpm engine`, она же запускается перед `dev` и `build`.

### Без WebGL (CHE-28)
`SceneLoader` до монтирования сцены проверяет WebGL (`webgl.ts`). Белого экрана нет ни в одном случае:
- **WebGL выключен или недоступен** (флаг браузера, нет драйвера, GPU в чёрном списке) — сообщение «3D-сцена недоступна» и 2D-доска (`board2d/Board2D.tsx`).
- **Canvas упал при создании рендера** — то же самое через error boundary вокруг сцены.
- **Контекст потерян по ходу** (`webglcontextlost`) — сообщение «3D-сцена сбросилась», 2D-доска и кнопка «Перезапустить 3D».

2D-доска читает тот же `sceneStore`, что и 3D: позиция, последний ход, шах, выбор и цели хода; клик по клетке уходит в `onSquare`, поэтому партию можно и смотреть, и играть (клик-клик). Панели партии (`children` в режиме `play`) остаются поверх. Проверить руками: Chromium с флагами `--disable-webgl --disable-3d-apis`.

## 3D-сцена

```
scene/
  Scene.tsx            Canvas, свет, окружение, пост-эффекты, камера
  SceneControls.tsx    панель: пауза, ход, заново, пресеты камеры
  board/               каменная доска, руны и координаты (canvas-текстуры)
  pieces/
    geometry.ts        процедурные фигуры: LatheGeometry + детали, < 5k треугольников
    materials.ts       «Светлый орден» (мрамор/серебро/голубой) и «Сумеречный» (обсидиан/бронза/янтарь)
    PieceModel.tsx     источник фигур: процедурные или GLB
    AnimatedPiece.tsx  ход (поворот → дуга → приземление), появление, взятие, мат
  effects/             свечи, искры при взятии, руны шаха
  game/                расстановка и применение UCI, тайминги, Zustand-стор, демо-партия
```

- **Ввод хода (CHE-27).** Клик-клик и drag-and-drop идут через один `sceneStore.onSquare`: нажатие выбирает фигуру, отпускание над легальной клеткой — «второй клик» по цели (значит, превращение и отправка хода общие). Логика — `game/dragStore.ts` (порог 4 px, второй палец игнорируется), указатель ведёт `DragController` в `board/BoardInput.tsx` (луч на плоскость высоты поднятой фигуры, камера на время нажатия выключена). Хитбокс по основанию: если луч сквозь модель попал в занятую клетку, берётся она. Фигура следует за курсором с контактной тенью, нелегальный дроп возвращает её (выбор остаётся), брошенная на цель садится за 0.16 с без повторного перелёта (`game/drop.ts`).
- **Демо-партия.** Пока нет ввода ходов (CHE-10) и правил в `chess-core` (CHE-5), сцена сама проигрывает партию 1858 года. `game/boardState.ts` только переставляет фигуры по UCI и легальность не проверяет.
- **Замена на GLB.** Когда Design (CHE-9) положит модели в `public/assets/pieces/<set>/<color>-<piece>.glb` (контракт §6), выставь `NEXT_PUBLIC_PIECE_SOURCE=glb`. Анимации перемещения останутся те же: они двигают группу, а не модель.
- **Производительность.** Геометрия и материалы общие на тип фигуры, свечи — два InstancedMesh, текстуры рисуются в canvas (нет внешних загрузок). `PerformanceMonitor` при просадке FPS сначала снижает DPR, потом выключает bloom.

## Действия партии (CHE-26)

Общие для всех режимов (против ИИ, вдвоём, онлайн) — режим только подключает их:

- **Превращение пешки.** `features/game/promotion.ts` → `choosePromotion({ from, to, color })`: при «автоферзе» сразу `'q'`, иначе меню над клеткой (`scene/board/PromotionMenu.tsx`, drei `Html`) и затемнение, которое блокирует остальные клики. Клик мимо или Esc — `null`: режим снимает выделение и ход не делает. Состояние меню — `sceneStore.promotion` / `askPromotion` / `answerPromotion`.
- **Сдаться / ничья.** `components/game/GameActions.tsx`: `ResignButton` (2 клика, откат через 3 с; второй клик раньше 300 мс игнорируется), `OfferDrawButton` + `DrawOfferNotice` (онлайн, REST `/resign`, `/draw`), `AgreeDrawButton` (ничья по согласию за одной доской).
- **Настройки.** `features/settings/settingsStore.ts` — Zustand `persist` в `localStorage['chess.settings']`; `autoQueen` по умолчанию выкл. Пока нет модалки настроек, переключатель `AutoQueenToggle` стоит в панели партии.
