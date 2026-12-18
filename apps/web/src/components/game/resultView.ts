'use client';

import { useEffect } from 'react';
import { create } from 'zustand';

/**
 * Свёрнута ли карточка итога (CHE-71). Одна на экран партии: крестик или Esc прячут карточку
 * и затемнение, игрок смотрит финальную позицию; кнопка «Итог партии» в панели возвращает её.
 * Новая партия, уход со страницы — карточка снова открыта.
 */
export const useResultView = create<{ closed: boolean; close: () => void; reopen: () => void }>((set) => ({
  closed: false,
  close: () => set({ closed: true }),
  reopen: () => set({ closed: false }),
}));

/** Видна ли карточка итога. Сбрасывает «свёрнуто», как только партия перестала быть оконченной. */
export function useResultShown(over: boolean): boolean {
  const closed = useResultView((s) => s.closed);
  useEffect(() => {
    if (!over) useResultView.getState().reopen();
  }, [over]);
  useEffect(() => () => useResultView.getState().reopen(), []);
  return over && !closed;
}
