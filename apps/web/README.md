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

- **Демо-партия.** Пока нет ввода ходов (CHE-10) и правил в `chess-core` (CHE-5), сцена сама проигрывает партию 1858 года. `game/boardState.ts` только переставляет фигуры по UCI и легальность не проверяет.
- **Замена на GLB.** Когда Design (CHE-9) положит модели в `public/assets/pieces/<set>/<color>-<piece>.glb` (контракт §6), выставь `NEXT_PUBLIC_PIECE_SOURCE=glb`. Анимации перемещения останутся те же: они двигают группу, а не модель.
- **Производительность.** Геометрия и материалы общие на тип фигуры, свечи — два InstancedMesh, текстуры рисуются в canvas (нет внешних загрузок). `PerformanceMonitor` при просадке FPS сначала снижает DPR, потом выключает bloom.
