'use client';

import dynamic from 'next/dynamic';
import { Component, useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { SceneFallback } from './SceneFallback';
import { SceneUnavailable } from './SceneUnavailable';
import { webglSupported, type SceneProblem } from './webgl';
import { useSceneStore } from './game/sceneStore';
import type { PieceColor } from './game/boardState';

// three.js работает только в браузере: грузим сцену без SSR и лениво.
const Scene = dynamic(() => import('./Scene').then((m) => m.Scene), {
  ssr: false,
  loading: () => <SceneFallback />,
});

/** Ошибка при создании WebGL-рендера (R3F бросает её из Canvas) — не белый экран, а 2D. */
class SceneBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error('3D-сцена не запустилась', error);
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

const noSubscribe = () => () => {};

interface SceneLoaderProps {
  /** demo — витринная партия на главной; play — доской управляет экран игры. */
  mode?: 'demo' | 'play';
  /**
   * Чья сторона внизу: 'w' (по умолчанию) — белые, 'b' — доска развёрнута на 180°.
   * Действует и на 3D-сцену (камера облетает доску), и на 2D-доску. Свободного вращения нет.
   */
  orientation?: PieceColor;
  children?: ReactNode;
}

export function SceneLoader({ mode = 'demo', orientation = 'w', children }: SceneLoaderProps) {
  useEffect(() => {
    useSceneStore.getState().setOrientation(orientation);
  }, [orientation]);

  // На сервере WebGL не проверить: до гидрации показываем заглушку загрузки.
  const supported = useSyncExternalStore(noSubscribe, webglSupported, () => null);
  const [problem, setProblem] = useState<SceneProblem | null>(null);
  const [attempt, setAttempt] = useState(0);

  const onUnsupported = useCallback(() => setProblem('unsupported'), []);
  const onContextLost = useCallback(() => setProblem('lost'), []);
  const retry = useCallback(() => {
    setProblem(null);
    setAttempt((n) => n + 1);
  }, []);

  if (supported === null) return <SceneFallback />;
  const shown = supported ? problem : 'unsupported';
  if (shown)
    return (
      <SceneUnavailable problem={shown} mode={mode} onRetry={shown === 'lost' ? retry : undefined}>
        {children}
      </SceneUnavailable>
    );
  return (
    <SceneBoundary key={attempt} onError={onUnsupported}>
      <Scene mode={mode} onContextLost={onContextLost}>
        {children}
      </Scene>
    </SceneBoundary>
  );
}
