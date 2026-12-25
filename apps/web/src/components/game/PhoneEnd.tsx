'use client';

import type { Color, GameResult } from '@chess/contract';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, type ReactNode } from 'react';
import { FriendNotices } from '@/components/friends/FriendNotices';
import { BackIcon, HomeIcon } from '@/components/ui/icons';
import { checksCost, useMoveCheck } from '@/features/moveCheck/moveCheckStore';
import { noAccuracyReason } from '@/features/review/accuracy';
import { formatAccuracy, ReviewAvatar, SIDE_NAME, type ReviewPlayer } from '@/features/review/parts';
import { useReviewStore } from '@/features/review/reviewStore';
import { useResultView } from './resultView';

export interface PhoneEndSummary {
  players: Record<Color, ReviewPlayer>;
  /** Мой цвет; null — на одном экране или зритель. */
  me: Color | null;
  result: GameResult;
  plies: number;
}

interface Props {
  title: string;
  detail?: string;
  meta?: string;
  rating?: ReactNode;
  summary?: PhoneEndSummary;
  children: ReactNode;
}

/**
 * Конец партии на телефоне в два шага (CHE-245): полоса под доской с «Дальше», финальная позиция видна целиком,
 * затем экран итога. Отменённой партии показывать нечего, она открывается сразу на втором шаге.
 */
export function PhoneEnd(props: Props) {
  const full = useResultView((s) => s.full);
  return full || !props.summary ? <EndScreen {...props} /> : <EndStrip {...props} />;
}

function EndStrip({ title, detail, summary }: Props) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  const { me, result } = summary!;
  const tone = me === null ? '' : result === '1/2-1/2' ? '' : (result === '1-0') === (me === 'w') ? ' win' : ' loss';
  // О мате игроку — одной фразой: «Мат! Вы победили».
  const mate = detail === 'Мат' && tone !== '';
  return (
    <section className={`ph-strip${tone}`} role="dialog" aria-label="Партия окончена">
      <p>
        <b>{mate ? `Мат! Вы ${tone === ' win' ? 'победили' : 'проиграли'}` : title}</b>
        {detail && !mate && <span>{detail}</span>}
      </p>
      <button ref={ref} type="button" className="btn primary" onClick={() => useResultView.getState().setFull(true)}>
        Дальше
      </button>
    </section>
  );
}

function EndScreen({ title, detail, meta, rating, summary, children }: Props) {
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  const analysis = useReviewStore((s) => s.summary);
  const canReview = useReviewStore((s) => s.game !== null && s.status !== 'error');
  const spent = useMoveCheck((s) => checksCost(s.slots.w.checks.length) + checksCost(s.slots.b.checks.length));
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('.btn.primary')?.focus({ preventScroll: true });
  }, []);
  const winner: Color | null = summary?.result === '1-0' ? 'w' : summary?.result === '0-1' ? 'b' : null;
  const player = (c: Color) => {
    const p = summary!.players[c];
    const s = analysis?.[c];
    return (
      <div className={`ph-end-player${winner === c ? ' won' : ''}`}>
        <ReviewAvatar avatar={p.avatar} size={64} />
        <b>{p.name}</b>
        {canReview && (
          <span className="ph-end-acc" aria-label={`Точность · ${SIDE_NAME[c]}`} data-testid={`end-accuracy-${c}`}>
            {s ? (s.accuracy === null ? '—' : `${formatAccuracy(s.accuracy)}%`) : <span className="skel" aria-label="считаем" />}
          </span>
        )}
      </div>
    );
  };
  const mine = summary?.me ?? 'w';
  const theirs = mine === 'w' ? 'b' : 'w';
  /** Причина «—» — отдельной строкой сетки: аватары и числа остаются на одном уровне. */
  const why = (c: Color, side: 'mine' | 'theirs') => {
    const reason = analysis && noAccuracyReason(analysis[c]);
    return reason && <p className={`ph-end-why ${side}`} data-testid={`end-accuracy-why-${c}`}>{reason}</p>;
  };
  return (
    <div ref={ref} className="ph-end" role="dialog" aria-label="Итог партии">
      <header className="ph-head">
        {summary && (
          <button type="button" className="ph-head-btn" aria-label="К доске" onClick={() => useResultView.getState().setFull(false)}>
            <BackIcon size={24} />
          </button>
        )}
        <p className="ph-head-title">Итог партии</p>
        <button type="button" className="ph-head-btn" aria-label="На главную" onClick={() => router.push('/')}>
          <HomeIcon />
        </button>
      </header>
      <FriendNotices />
      <div className="ph-end-body">
        {summary && (
          <div className="ph-end-players">
            {player(mine)}
            <span className="ph-end-vs">{canReview && 'Точность'}</span>
            {player(theirs)}
            {why(mine, 'mine')}
            {why(theirs, 'theirs')}
          </div>
        )}
        <div className="ph-end-text">
          <h2>{title}</h2>
          <p>{[detail, meta].filter(Boolean).join(' · ')}</p>
        </div>
        {(rating || spent > 0) && (
          <div className="ph-end-stats">
            {rating}
            {summary && spent > 0 && (
              <div className="ph-end-brains" data-testid="end-brains">
                <img src="/assets/theme/monsters/brain-icon.png" alt="" width={24} height={24} draggable={false} />
                <span>
                  <b>−{spent}</b> за проверки
                </span>
              </div>
            )}
          </div>
        )}
        <div className="acts">{children}</div>
      </div>
    </div>
  );
}
