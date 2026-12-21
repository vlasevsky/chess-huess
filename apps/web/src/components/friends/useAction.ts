import { useCallback, useEffect, useRef, useState } from 'react';

/** Запрос по кнопке: пока летит — `busy`, не вышло — текст ошибки. */
export function useAction(errorText: (e: unknown) => string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const run = useCallback(
    async (action: () => Promise<void>): Promise<boolean> => {
      setBusy(true);
      setError(null);
      try {
        await action();
        if (alive.current) setBusy(false);
        return true;
      } catch (e) {
        if (alive.current) {
          setError(errorText(e));
          setBusy(false);
        }
        return false;
      }
    },
    [errorText],
  );
  return { busy, error, run };
}
