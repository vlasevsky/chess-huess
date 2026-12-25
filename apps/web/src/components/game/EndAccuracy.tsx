'use client';

import type { Color, GameResult } from '@chess/contract';
import { noAccuracyReason, SHORT_GAME } from '@/features/review/accuracy';
import { formatAccuracy, ReviewAvatar, SIDE_NAME, type ReviewPlayer } from '@/features/review/parts';
import { useReviewStore } from '@/features/review/reviewStore';

/** Кто с кем играл и чем кончилось: для блока точности и полосы на телефоне. */
export interface EndSummary {
  players: Record<Color, ReviewPlayer>;
  /** Мой цвет; null — зритель. */
  me: Color | null;
  result: GameResult;
  plies: number;
}

/**
 * Точность обеих сторон в итоге партии (CHE-245, CHE-287): число, «считаем» или «—» с причиной у каждого цвета.
 * Разбора нет (короткая партия) — вместо чисел одна строка, почему. Те же данные, что в разборе и на карточке.
 */
export function EndAccuracy({ players, me, result }: EndSummary) {
  const analysis = useReviewStore((s) => s.summary);
  const canReview = useReviewStore((s) => s.game !== null);
  const failed = useReviewStore((s) => s.game !== null && s.status === 'error');
  const winner: Color | null = result === '1-0' ? 'w' : result === '0-1' ? 'b' : null;
  const mine = me ?? 'w';
  const theirs = mine === 'w' ? 'b' : 'w';
  const player = (c: Color) => {
    const side = analysis?.[c];
    return (
      <div className={`end-player ${c === mine ? 'mine' : 'theirs'}${winner === c ? ' won' : ''}`}>
        <ReviewAvatar avatar={players[c].avatar} size={64} />
        <b>
          <i className={`end-color ${c}`} aria-hidden />
          <span>{players[c].name}</span>
        </b>
        {canReview && (
          <span className="end-acc" role="img" aria-label={`Точность · ${SIDE_NAME[c]}: ${side ? accuracyText(side.accuracy) : failed ? 'нет' : 'считаем'}`} data-testid={`end-accuracy-${c}`}>
            {side ? accuracyText(side.accuracy) : failed ? '—' : <span className="skel" />}
          </span>
        )}
      </div>
    );
  };
  /** Причина «—» — отдельной строкой сетки: аватары и числа остаются на одном уровне. */
  const why = (c: Color, place: 'mine' | 'theirs') => {
    const reason = analysis && noAccuracyReason(analysis[c]);
    return reason && <p className={`end-why ${place}`} data-testid={`end-accuracy-why-${c}`}>{reason}</p>;
  };
  return (
    <div className="end-players" role="group" aria-label={canReview ? 'Точность' : 'Игроки'}>
      {player(mine)}
      <span className="end-vs">{canReview && 'Точность'}</span>
      {player(theirs)}
      {why(mine, 'mine')}
      {why(theirs, 'theirs')}
      {(failed || !canReview) && (
        <p className="end-note" data-testid="end-note">
          {failed ? 'Точность не посчиталась. Повторить можно в разборе.' : SHORT_GAME}
        </p>
      )}
    </div>
  );
}

const accuracyText = (accuracy: number | null) => (accuracy === null ? '—' : `${formatAccuracy(accuracy)}%`);
