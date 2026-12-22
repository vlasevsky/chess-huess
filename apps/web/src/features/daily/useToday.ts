'use client';

import { useSyncExternalStore } from 'react';
import { localDateKey, secondsUntilMidnight } from './dailyStore';

/** Будит подписчика в локальную полночь и при возврате на вкладку (таймеры спящей вкладки опаздывают). */
function subscribe(onChange: () => void): () => void {
  let timer = 0;
  const arm = () => {
    timer = window.setTimeout(
      () => {
        onChange();
        arm();
      },
      (secondsUntilMidnight() + 1) * 1000,
    );
  };
  arm();
  document.addEventListener('visibilitychange', onChange);
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener('visibilitychange', onChange);
  };
}

/** Сегодняшняя дата YYYY-MM-DD, сама меняется в 00:00. На сервере и при гидрации — пустая строка. */
export const useToday = (): string =>
  useSyncExternalStore(
    subscribe,
    () => localDateKey(),
    () => '',
  );
