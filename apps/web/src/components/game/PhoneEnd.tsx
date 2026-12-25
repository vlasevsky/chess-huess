'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, type ReactNode } from 'react';
import { FriendNotices } from '@/components/friends/FriendNotices';
import { BackIcon, HomeIcon } from '@/components/ui/icons';
import { checksCost, useMoveCheck } from '@/features/moveCheck/moveCheckStore';
import { EndAccuracy, type EndSummary } from './EndAccuracy';
import { useResultView } from './resultView';

interface Props {
  title: string;
  detail?: string;
  meta?: string;
  rating?: ReactNode;
  summary?: EndSummary;
  /** «Реванш» на полосе под доской: второй шаг для него не нужен (CHE-287). */
  rematch?: ReactNode;
  children: ReactNode;
}

/**
 * Конец партии на телефоне в два шага (CHE-245, CHE-287): полоса под доской — результат, причина, «Итоги и разбор»
 * и «Реванш», финальная позиция видна целиком; затем экран итога. Отменённой партии показывать нечего, она открывается сразу на втором шаге.
 */
export function PhoneEnd(props: Props) {
  const full = useResultView((s) => s.full);
  return full || !props.summary ? <EndScreen {...props} /> : <EndStrip {...props} />;
}

function EndStrip({ title, detail, summary, rematch }: Props) {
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
      <div className="ph-strip-acts">
        {rematch}
        <button ref={ref} type="button" className="btn primary" onClick={() => useResultView.getState().setFull(true)}>
          Итоги и разбор
        </button>
      </div>
    </section>
  );
}

function EndScreen({ title, detail, meta, rating, summary, children }: Props) {
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  const spent = useMoveCheck((s) => checksCost(s.slots.w.checks.length) + checksCost(s.slots.b.checks.length));
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('.btn.primary')?.focus({ preventScroll: true });
  }, []);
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
        <div className="ph-end-text">
          <h2>{title}</h2>
          <p>{[detail, meta].filter(Boolean).join(' · ')}</p>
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
        </div>
        {summary && <EndAccuracy {...summary} />}
        <div className="acts">{children}</div>
      </div>
    </div>
  );
}
