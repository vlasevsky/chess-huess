'use client';

import { useEffect } from 'react';

export type StateArtName = 'history' | 'friends' | 'waiting' | 'goals' | 'review' | 'offline';

const srcOf = (name: StateArtName) => `/assets/theme/states/${name}.webp`;

/**
 * Рисунок состояния (CHE-270, docs/design/states.md). Декор: статус всегда написан рядом текстом, скринридер картинку пропускает.
 * Размер задаёт место через `--art`.
 */
export function StateArt({ name }: { name: StateArtName }) {
  // `lazy`: спрятанный на узком экране рисунок не загружается.
  return <img className="state-art" src={srcOf(name)} loading="lazy" alt="" width={512} height={512} decoding="async" draggable={false} />;
}

let offlineArt: HTMLImageElement | null = null;

/** Без сети рисунок «нет связи» уже не загрузить, поэтому там, где связь может пропасть, он запасается заранее (25 КБ). */
export function useOfflineArt(online: boolean) {
  useEffect(() => {
    if (!online || offlineArt) return;
    offlineArt = new Image();
    offlineArt.src = srcOf('offline');
  }, [online]);
}
