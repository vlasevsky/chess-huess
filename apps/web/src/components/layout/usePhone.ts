'use client';

import { useSyncExternalStore } from 'react';

/** Телефон стоя, ширина до 600px (CHE-245). То же условие в `@media` в styles/phone.css: меняете одно — меняйте и второе. */
export const PHONE_QUERY = '(max-width: 600px) and (min-height: 501px), (max-width: 600px) and (max-aspect-ratio: 5/4)';

function query(): MediaQueryList | null {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(PHONE_QUERY) : null;
}

export const isPhone = (): boolean => query()?.matches === true;

function subscribe(onChange: () => void): () => void {
  const q = query();
  q?.addEventListener?.('change', onChange);
  return () => q?.removeEventListener?.('change', onChange);
}

/** Телефон стоя: партия, итог и разбор собраны иначе, чем на широком экране, одного CSS мало. */
export function usePhone(): boolean {
  return useSyncExternalStore(subscribe, isPhone, () => false);
}
