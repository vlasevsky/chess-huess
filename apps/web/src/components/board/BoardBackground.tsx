'use client';

import { useBoardTheme } from './theme';

/** Слой «фон»: светлый фон темы + 3 живых монстрика, неспешно ползающих по заднему плану. */
export function BoardBackground() {
  const bg = useBoardTheme((s) => s.theme.background);
  return (
    <div className="board-bg" style={{ background: bg.css, filter: bg.filter }} aria-hidden data-layer={bg.id}>
      <img className="bg-crawler bg-crawler-1" src="/assets/theme/monsters/crawl-green.png" alt="" draggable={false} />
      <img className="bg-crawler bg-crawler-2" src="/assets/theme/monsters/crawl-purple.png" alt="" draggable={false} />
      <img className="bg-crawler bg-crawler-3" src="/assets/theme/monsters/crawl-cyan.png" alt="" draggable={false} />
    </div>
  );
}
