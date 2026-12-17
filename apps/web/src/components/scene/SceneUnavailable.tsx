'use client';

import type { ReactNode } from 'react';
import { Board2D } from './board2d/Board2D';
import { useAutoplay } from './game/useAutoplay';
import type { SceneProblem } from './webgl';

const TEXTS: Record<SceneProblem, { title: string; body: string }> = {
  unsupported: {
    title: '3D-сцена недоступна',
    body: 'Браузер не включил WebGL, поэтому показываем простую доску. Чтобы вернуть 3D, включите аппаратное ускорение в настройках браузера и обновите страницу.',
  },
  lost: {
    title: '3D-сцена сбросилась',
    body: 'Видеокарта перезапустила графику. Партия не пострадала: пока играем на простой доске.',
  },
};

function Autoplay() {
  useAutoplay();
  return null;
}

/** Замена 3D-сцены без WebGL: понятное сообщение и 2D-доска из того же sceneStore. */
export function SceneUnavailable({
  problem,
  mode,
  onRetry,
  children,
}: {
  problem: SceneProblem;
  mode: 'demo' | 'play';
  onRetry?: () => void;
  children?: ReactNode;
}) {
  const text = TEXTS[problem];
  return (
    <div className={`scene-root scene-2d ${mode}`} data-testid="scene-2d">
      <div className="board2d-wrap">
        <Board2D />
      </div>
      <div className="scene-notice" role="alert">
        <strong>{text.title}</strong>
        <p>{text.body}</p>
        {onRetry && (
          <button type="button" className="btn" onClick={onRetry}>
            Перезапустить 3D
          </button>
        )}
      </div>
      {mode === 'demo' ? <Autoplay /> : children}
    </div>
  );
}
