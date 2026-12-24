'use client';

import type { Color } from '@chess/contract';
import { forwardRef } from 'react';
import { cardMoment, cardTitle, lastMoveCaption, momentLabel, neutralReason } from './model';
import { EvalGraph, formatAccuracy, RateMark, ReviewAvatar, SIDE_NAME, titleOf, type ReviewPlayer } from './parts';
import { useReviewStore } from './reviewStore';
import { SITE_NAME } from '@/features/about/brand';
import { formatSan } from '@/features/game/notation';
import { useSettings } from '@/features/settings/settingsStore';

const KNIGHT = '/assets/pieces/master-hall/wN.svg?v=2';

/**
 * Карточка итогов 1080×1350 (docs/design/review.md, prototype/share-card.html): одинаковая у обоих
 * игроков. Белая панель — белые, фиолетовая — чёрные, те же цвета на графике. Узел — источник PNG.
 */
export const ShareCard = forwardRef<HTMLDivElement, { players: Record<Color, ReviewPlayer>; meta: string }>(function ShareCard(
  { players, meta },
  ref,
) {
  const game = useReviewStore((s) => s.game);
  const summary = useReviewStore((s) => s.summary);
  const curve = useReviewStore((s) => s.curve);
  const notation = useSettings((s) => s.notation);
  if (!game || !summary) return null;
  const winner: Color | null = game.result === '1-0' ? 'w' : game.result === '0-1' ? 'b' : null;
  const line = [neutralReason(game.result, game.endReason), meta].filter(Boolean).join(' · ');
  const moments = { w: cardMoment(summary.w, game.plies), b: cardMoment(summary.b, game.plies) };
  // На графике — только два хода, названные в панелях: остальные точки на картинке нечем подписать.
  const dots = [moments.w, moments.b].flatMap((m) =>
    m.ply && m.badge ? [{ ply: m.ply.ply, rate: m.badge.rate, label: momentLabel(m.ply, m.badge) }] : [],
  );

  const moment = (c: Color) => {
    const m = moments[c];
    if (!m.ply || !m.badge || !m.cls) {
      return (
        <div className="sc-mo clean" data-testid={`card-moment-${c}`}>
          <RateMark rate="good" mark="✓" cls="good" />
          <div className="v">Без ошибок</div>
        </div>
      );
    }
    return (
      <div className="sc-mo" data-testid={`card-moment-${c}`}>
        <RateMark rate={m.badge.rate} mark={m.badge.mark} cls={m.cls} />
        <div className="k">{m.kind === 'best' ? 'Лучший ход' : 'Главный промах'}</div>
        <div className="v">
          {m.ply.no} {formatSan(m.ply.san, notation)}
        </div>
      </div>
    );
  };

  const player = (c: Color) => (
    <div className={`sc-pl ${c}`} data-testid={`card-${c}`}>
      <div className="sc-ava">
        <ReviewAvatar avatar={players[c].avatar} size={178} />
        {winner === c && <span className="sc-win">Победа</span>}
      </div>
      <div className="sc-name">{players[c].name}</div>
      {/* На одном экране ник и есть сторона — второй раз не пишем, высота строки остаётся. */}
      <div className={`sc-side${players[c].name.toLowerCase() === SIDE_NAME[c] ? ' same' : ''}`}>{SIDE_NAME[c]}</div>
      <div className="sc-acc">
        {formatAccuracy(summary[c].accuracy)}
        <small>%</small>
        <span className="sc-acc-lbl">точность</span>
      </div>
      <div className="sc-rank">«{titleOf(summary[c].title)}»</div>
      {moment(c)}
    </div>
  );

  return (
    <div ref={ref} className="sc-card" data-testid="share-card">
      <div>
        <div className="sc-title">{cardTitle(game.result)}</div>
        <div className="sc-meta">{line}</div>
      </div>
      <div className="sc-duel">
        {player('w')}
        {player('b')}
      </div>
      <div>
        <EvalGraph curve={curve} dots={dots} className="sc-graph" asImage />
        <div className="sc-gcap">
          <span>Начало</span>
          <span>Перелом партии</span>
          <span>{lastMoveCaption(game.plies.length)}</span>
        </div>
      </div>
      <div className="sc-brand">
        <img src={KNIGHT} alt="" />
        {SITE_NAME}
      </div>
    </div>
  );
});
