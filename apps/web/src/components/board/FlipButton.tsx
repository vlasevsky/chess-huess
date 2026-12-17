'use client';

import { useBoardStore } from './game/boardStore';

/** Развернуть доску на 180° (⇅). Режим задаёт исходную ориентацию, кнопка только переключает вид. */
export function FlipButton() {
  return (
    <button
      type="button"
      className="btn"
      onClick={() => {
        const s = useBoardStore.getState();
        s.setOrientation(s.orientation === 'w' ? 'b' : 'w');
      }}
    >
      Перевернуть
    </button>
  );
}
