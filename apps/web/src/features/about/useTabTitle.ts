'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { pageTitle } from './brand';

function subscribeHidden(listener: () => void) {
  document.addEventListener('visibilitychange', listener);
  return () => document.removeEventListener('visibilitychange', listener);
}

/**
 * Заголовок вкладки по состоянию экрана (CHE-241): «{page} · ChessBerry», а пока вкладка в фоне и ход
 * мой — «● Your move · ChessBerry». `page: null` оставляет заголовок страницы из `metadata`.
 */
export function useTabTitle(page: string | null, myTurn = false) {
  const hidden = useSyncExternalStore(subscribeHidden, () => document.hidden, () => false);
  const shown = myTurn && hidden ? '● Your move' : page;

  useEffect(() => {
    if (shown === null) return;
    const mine = pageTitle(shown);
    let base = document.title;
    const apply = () => {
      if (document.title === mine) return;
      base = document.title;
      document.title = mine;
    };
    apply();
    // Next вставляет <title> из metadata и позже нас (потоковая metadata, переход между страницами).
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      if (document.title === mine) document.title = base;
    };
  }, [shown]);
}
