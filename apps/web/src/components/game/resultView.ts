'use client';

import { useEffect } from 'react';
import { create } from 'zustand';

/** Шаг конца партии (CHE-287): `false` — карточка рядом с доской, `true` — «Итог партии». Один на экран партии. */
export const useResultView = create<{
  full: boolean;
  setFull: (full: boolean) => void;
}>((set) => ({
  full: false,
  setFull: (full) => set({ full }),
}));

/** Новая партия и уход со страницы возвращают первый шаг. */
export function useResultReset(over: boolean) {
  useEffect(() => {
    if (!over) useResultView.getState().setFull(false);
  }, [over]);
  useEffect(() => () => useResultView.getState().setFull(false), []);
}
