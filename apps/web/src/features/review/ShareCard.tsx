'use client';

import type { Color, Game } from '@chess/contract';
import { forwardRef } from 'react';
import { BRAND_MARK, SITE_DOMAIN, SITE_NAME } from '@/features/about/brand';
import { ratingDelta } from '@/features/rated/RatingChange';
import { advantageText, cardSubject, controlOf, fullMoves, needsCrown } from './card';
import { movesWord, reviewHeadline } from './model';
import { formatAccuracy, ReviewAvatar, titleOf, type ReviewPlayer } from './parts';
import { useReviewStore } from './reviewStore';

const CROWN = '/assets/theme/share/crown.svg';

/** Эмодзи в нике шире букв и считаются за два: мельче, но в одну строку, иначе адрес внизу не поместится. */
const longName = (name: string) => (name.length > 16 ? ' long' : '');

export interface ShareCardProps {
  players: Record<Color, ReviewPlayer>;
  /** От чьего лица карточка; null — зритель: победитель или, при ничьей, оба. */
  me: Color | null;
  /** «28 ходов · 5+0». */
  meta: string;
  ratingChange?: Game['ratingChange'];
}

/**
 * Карточка итогов 1080×1350 (CHE-233, docs/design/review.md): кто победил, насколько уверенно и где
 * играть. Узел — источник PNG, поэтому картинки здесь только через `<img>`.
 */
export const ShareCard = forwardRef<HTMLDivElement, ShareCardProps>(function ShareCard({ players, me, meta, ratingChange }, ref) {
  const game = useReviewStore((s) => s.game);
  const summary = useReviewStore((s) => s.summary);
  const subject = game && cardSubject(game.result, me);
  if (!game || !summary || !subject) return null;
  const draw = game.result === '1/2-1/2';
  const both = subject === 'both';
  const opponent = players[subject === 'w' ? 'b' : 'w'].name;
  const reason = reviewHeadline(game.result, game.endReason, both ? null : subject).reason;
  const rating = both ? null : ratingChange?.[subject];
  const accuracy = { w: summary.w.accuracy, b: summary.b.accuracy };
  const own = both ? null : accuracy[subject];
  const crown = !draw && !both && needsCrown(players[subject].avatar);

  const moves = fullMoves(game.plies.length);
  const word = movesWord(moves);
  const stats: [label: string, value: string][] = [
    ...(own === null ? [] : [['Точность', `${formatAccuracy(own)}%`] as [string, string]]),
    [word[0]!.toUpperCase() + word.slice(1), String(moves)],
    ...(rating ? [['Рейтинг', ratingDelta(rating)] as [string, string]] : []),
  ];

  return (
    <div ref={ref} className={`sc-card${draw ? ' draw' : ''}`} data-testid="share-card">
      <div className="sc-who">
        {both ? (
          <div className="sc-pair">
            <ReviewAvatar avatar={players.w.avatar} size={400} />
            <ReviewAvatar avatar={players.b.avatar} size={400} />
          </div>
        ) : (
          <>
            <div className={`sc-ava${crown ? ' crowned' : ''}`}>
              <ReviewAvatar avatar={players[subject].avatar} size={380} />
              {crown && <img className="sc-crown" src={CROWN} alt="" data-testid="card-crown" />}
            </div>
            <div className={`sc-name${longName(players[subject].name)}`}>{players[subject].name}</div>
            <div className="sc-rank">{titleOf(summary[subject].title)}</div>
          </>
        )}
      </div>
      <div>
        <div className="sc-title">{draw ? 'Ничья' : 'Победа!'}</div>
        <div className={`sc-opp${both ? '' : longName(opponent)}`}>{both ? `${players.w.name} и ${players.b.name}` : `${draw ? 'с' : 'над'} ${opponent}`}</div>
      </div>
      {!draw && !both && (
        <div className="sc-adv" data-testid="card-advantage">
          {advantageText(game, subject, accuracy)}
        </div>
      )}
      <dl className="sc-stats">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="sc-meta">{[reason, controlOf(meta)].filter(Boolean).join(' · ')}</div>
      <div className="sc-brand">
        <img src={BRAND_MARK} alt="" />
        <b>{SITE_NAME}</b>
        <span>{SITE_DOMAIN}</span>
      </div>
    </div>
  );
});
