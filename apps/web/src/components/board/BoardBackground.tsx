'use client';

import { useBoardTheme } from './theme';

/** Слой «фон»: чистый светлый фон темы без отвлекающих объектов. */
export function BoardBackground() {
  const bg = useBoardTheme((s) => s.theme.background);
  return <div className="board-bg" style={{ background: bg.css, filter: bg.filter }} aria-hidden data-layer={bg.id} />;
}
