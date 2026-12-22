import { useEffect } from 'react';
import { useRated } from './ratedStore';

/** Включён ли режим; спрашивает сервер при открытии экрана. */
export function useRatedEnabled(): boolean {
  useEffect(() => void useRated.getState().loadConfig(), []);
  return useRated((s) => s.enabled);
}
