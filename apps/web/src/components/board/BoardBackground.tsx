'use client';

import { CrawlingMonsters } from './CrawlingMonsters';
import { useBoardTheme } from './theme';

/** Слой «фон»: светлый фон темы + 3 живых монстрика, шагающих и ползающих по заднему плану. */
export function BoardBackground() {
  const bg = useBoardTheme((s) => s.theme.background);
  return (
    <div className="board-bg" style={{ background: bg.css, filter: bg.filter }} aria-hidden data-layer={bg.id}>
      <CrawlingMonsters />
    </div>
  );
}
