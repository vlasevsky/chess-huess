import { useCallback, useEffect, useRef } from 'react';

/** Открыт ли ещё экран, который начал запрос: поздний ответ не должен уводить игрока с другого экрана. */
export function useAlive(): () => boolean {
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  return useCallback(() => alive.current, []);
}
