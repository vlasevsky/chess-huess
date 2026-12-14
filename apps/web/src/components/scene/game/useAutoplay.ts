'use client';

import { useEffect } from 'react';
import { DEMO_LENGTH, useSceneStore } from './sceneStore';

/** Пауза между ходами и после мата (мс). */
export const STEP_MS = 1700;
export const FIRST_MOVE_MS = 2200;
export const RESTART_MS = 5500;

/** Автопроигрывание демо-партии: ход за ходом, после мата — заново. */
export function useAutoplay() {
  const playing = useSceneStore((s) => s.playing);
  const ply = useSceneStore((s) => s.ply);
  const generation = useSceneStore((s) => s.generation);

  useEffect(() => {
    if (!playing) return;
    const { step, reset } = useSceneStore.getState();
    const done = ply >= DEMO_LENGTH;
    const delay = done ? RESTART_MS : ply === 0 ? FIRST_MOVE_MS : STEP_MS;
    const id = window.setTimeout(done ? reset : step, delay);
    return () => window.clearTimeout(id);
  }, [playing, ply, generation]);
}
