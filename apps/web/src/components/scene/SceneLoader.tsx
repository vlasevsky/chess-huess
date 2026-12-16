'use client';

import dynamic from 'next/dynamic';
import type { ReactNode } from 'react';
import { SceneFallback } from './SceneFallback';

// three.js работает только в браузере: грузим сцену без SSR и лениво.
const Scene = dynamic(() => import('./Scene').then((m) => m.Scene), {
  ssr: false,
  loading: () => <SceneFallback />,
});

export function SceneLoader({ mode = 'demo', children }: { mode?: 'demo' | 'play'; children?: ReactNode }) {
  return <Scene mode={mode}>{children}</Scene>;
}
