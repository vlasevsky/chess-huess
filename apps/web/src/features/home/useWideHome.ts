'use client';

import { useSyncExternalStore } from 'react';

/** Широкая главная (CHE-277). То же условие в `@media` в styles/home.css: меняете одно — меняйте и второе. */
export const WIDE_HOME_QUERY = '(min-width: 1280px) and (min-height: 501px) and (orientation: landscape)';

function query(): MediaQueryList | null {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(WIDE_HOME_QUERY) : null;
}

function subscribe(onChange: () => void): () => void {
  const q = query();
  q?.addEventListener?.('change', onChange);
  return () => q?.removeEventListener?.('change', onChange);
}

/** Цели дня стоят в разметке после кнопки запуска: порядок Tab и скринридера совпадает с тем, что на экране. */
export function useWideHome(): boolean {
  return useSyncExternalStore(subscribe, () => query()?.matches === true, () => false);
}
