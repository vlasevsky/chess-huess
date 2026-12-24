import { useEffect } from 'react';
import { useRated } from './ratedStore';

/** Паузы перед новыми вопросами, если сервер не ответил. */
const RETRY_MS = [2_000, 5_000, 15_000, 30_000];

/**
 * Включён ли режим; спрашивает сервер при открытии экрана. Нет ответа — спрашивает снова: у гостя в новом
 * браузере прошлого ответа нет, и без повтора режим не появился бы до перезагрузки страницы (CHE-244).
 */
export function useRatedEnabled(): boolean {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let closed = false;
    const ask = async (attempt: number) => {
      const answered = await useRated.getState().loadConfig();
      if (!answered && !closed && attempt < RETRY_MS.length) timer = setTimeout(() => void ask(attempt + 1), RETRY_MS[attempt]);
    };
    void ask(0);
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  }, []);
  return useRated((s) => s.enabled);
}
