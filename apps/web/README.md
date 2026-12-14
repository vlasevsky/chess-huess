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
