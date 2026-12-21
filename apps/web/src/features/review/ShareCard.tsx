'use client';

import type { Color } from '@chess/contract';
import { forwardRef } from 'react';
import { cardDate, cardMoment, cardTitle, lastMoveCaption, neutralReason } from './model';
import { EvalGraph, formatAccuracy, RateMark, ReviewAvatar, SIDE_NAME, titleOf, useGraphDots, type ReviewPlayer } from './parts';
import { useReviewStore } from './reviewStore';
import { formatSan } from '@/features/game/notation';
import { useSettings } from '@/features/settings/settingsStore';

const KNIGHT = '/assets/pieces/master-hall/wN.svg?v=2';
const BANNER = '/assets/theme/master-hall/banner.webp';

/**
 * Карточка итогов 1080×1350 (docs/design/review.md, prototype/share-card.html): нейтральный
 * «постер дуэли», одинаковый у обоих игроков. Тот же узел — превью в модалке и источник PNG.
 */
export const ShareCard = forwardRef<HTMLDivElement, { players: Record<Color, ReviewPlayer>; meta: string; date: Date }>(function ShareCard(
  { players, meta, date },
  ref,
) {
  const game = useReviewStore((s) => s.game);
  const opening = useReviewStore((s) => s.analysis?.opening);
  const summary = useReviewStore((s) => s.summary);
  const curve = useReviewStore((s) => s.curve);
  const dots = useGraphDots();
  const notation = useSettings((s) => s.notation);
  if (!game || !summary) return null;
  const winner: Color | null = game.result === '1-0' ? 'w' : game.result === '0-1' ? 'b' : null;
  const line = [neutralReason(game.result, game.endReason), opening ? `${opening.eco} ${opening.name}` : null, meta, cardDate(date)]
    .filter(Boolean)
    .join(' · ');

  const player = (c: Color) => {
    const s = summary[c];
    const win = winner === c;
    return (
      <div className={`sc-pl${win ? ' win' : ''}`} data-testid={`card-${c}`}>
        <div className="sc-ava">
          <ReviewAvatar avatar={players[c].avatar} size={180} />
          {win && <span className="sc-win">Победа</span>}
        </div>
        <div className="sc-name">{players[c].name}</div>
        {/* На одном экране ник и есть сторона — второй раз не пишем, высота строки остаётся. */}
        <div className={`sc-side${players[c].name.toLowerCase() === SIDE_NAME[c] ? ' same' : ''}`}>{SIDE_NAME[c]}</div>
        <div className="sc-acc">
          {formatAccuracy(s.accuracy)}
          <small>%</small>
        </div>
        <div className="sc-acc-lbl">точность</div>
        <div className="sc-title">«{titleOf(s.title)}»</div>
      </div>
    );
  };

  const moment = (c: Color) => {
    const m = cardMoment(summary[c], game.plies);
    if (m.kind === 'clean' || !m.ply || !m.badge) {
      return (
        <div className="sc-mo clean" data-rate="good" data-testid={`card-moment-${c}`}>
          <RateMark rate="good" mark="✓" />
          <div className="k">Главный ход · {SIDE_NAME[c]}</div>
          <div className="v">Без ошибок</div>
        </div>
      );
    }
    return (
      <div className="sc-mo" data-rate={m.badge.rate} data-testid={`card-moment-${c}`}>
        <RateMark rate={m.badge.rate} mark={m.badge.mark} />
        <div className="k">
          {m.kind === 'best' ? 'Лучший ход' : 'Главный промах'} · {SIDE_NAME[c]}
        </div>
        <div className="v">
          {m.ply.no} {formatSan(m.ply.san, notation)}
          <span className="w">{m.badge.label}</span>
        </div>
      </div>
    );
  };

  return (
    <div ref={ref} className="sc-card" data-testid="share-card">
      <i className="sc-corner tl" />
      <i className="sc-corner tr" />
      <i className="sc-corner bl" />
      <i className="sc-corner br" />
      <div className="sc-ribbon">
        <img src={BANNER} alt="" />
        <span>{cardTitle(game.result)}</span>
      </div>
      <div className="sc-meta">{line}</div>
      <div className="sc-duel">
        {player('w')}
        <span className="sc-vs">
          <img src={KNIGHT} alt="" />
        </span>
        {player('b')}
      </div>
      <div className="sc-moments">
        {moment('w')}
        {moment('b')}
      </div>
      <div className="sc-gwrap">
        <EvalGraph curve={curve} dots={dots} className="sc-graph" asImage />
        <div className="sc-gcap">
          <span>Начало</span>
          <span>Перелом партии</span>
          <span>{lastMoveCaption(game.plies.length)}</span>
        </div>
      </div>
      <div className="sc-brand">
        <img src={KNIGHT} alt="" />
        <b>Chess-Huess</b>
        <span>шахматы с другом по ссылке</span>
      </div>
    </div>
  );
});
