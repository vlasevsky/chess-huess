'use client';

import { DEMO_TITLE } from './game/demoGame';
import { DEMO_LENGTH, useSceneStore } from './game/sceneStore';

/** Панель поверх сцены: статус демо-партии, пауза, перезапуск, пресеты камеры. */
export function SceneControls() {
  const ply = useSceneStore((s) => s.ply);
  const lastSan = useSceneStore((s) => s.lastSan);
  const mated = useSceneStore((s) => s.mated);
  const playing = useSceneStore((s) => s.playing);
  const camera = useSceneStore((s) => s.camera);
  const { togglePlay, reset, step, setCamera } = useSceneStore.getState();

  const moveNo = Math.ceil(ply / 2);
  const status = ply === 0 ? 'Начальная позиция' : `${moveNo}${ply % 2 === 1 ? '.' : '…'} ${lastSan}${mated ? ' — мат' : ''}`;

  return (
    <div className="scene-controls" role="toolbar" aria-label="Управление демо-партией">
      <div className="scene-status">
        <span className="scene-title">{DEMO_TITLE}</span>
        <span aria-live="polite">{status}</span>
      </div>
      <div className="scene-buttons">
        <button type="button" onClick={togglePlay}>
          {playing ? 'Пауза' : 'Играть'}
        </button>
        <button type="button" onClick={step} disabled={playing || ply >= DEMO_LENGTH}>
          Ход
        </button>
        <button type="button" onClick={reset}>
          Заново
        </button>
        <span className="scene-sep" aria-hidden />
        <button type="button" aria-pressed={camera === 'player'} onClick={() => setCamera('player')}>
          Из-за белых
        </button>
        <button type="button" aria-pressed={camera === 'top'} onClick={() => setCamera('top')}>
          Сверху
        </button>
      </div>
    </div>
  );
}
