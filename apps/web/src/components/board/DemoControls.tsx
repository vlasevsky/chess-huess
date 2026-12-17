'use client';

import { DEMO_TITLE } from './game/demoGame';
import { DEMO_LENGTH, useBoardStore } from './game/boardStore';

/** Панель под доской на главной: статус демо-партии, пауза, перезапуск, разворот доски. */
export function DemoControls() {
  const ply = useBoardStore((s) => s.ply);
  const lastSan = useBoardStore((s) => s.lastSan);
  const mated = useBoardStore((s) => s.mated);
  const playing = useBoardStore((s) => s.playing);
  const orientation = useBoardStore((s) => s.orientation);
  const { togglePlay, reset, step, setOrientation } = useBoardStore.getState();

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
        <button type="button" aria-pressed={orientation === 'b'} onClick={() => setOrientation(orientation === 'w' ? 'b' : 'w')}>
          Перевернуть
        </button>
      </div>
    </div>
  );
}
