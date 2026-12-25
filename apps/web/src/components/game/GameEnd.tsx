'use client';

import type { Color, GameResult } from '@chess/contract';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, type ReactNode } from 'react';
import { FriendNotices } from '@/components/friends/FriendNotices';
import { usePhone } from '@/components/layout/usePhone';
import { BackIcon, HomeIcon } from '@/components/ui/icons';
import { checksCost, useMoveCheck } from '@/features/moveCheck/moveCheckStore';
import { accuracyView } from '@/features/review/accuracy';
import { ReviewAvatar, SIDE_NAME, type ReviewPlayer } from '@/features/review/parts';
import { useReviewStore } from '@/features/review/reviewStore';
import { useResultView } from './resultView';

export interface GameEndSummary {
  players: Record<Color, ReviewPlayer>;
  /** Мой цвет; null — на одном экране или зритель. */
  me: Color | null;
  result: GameResult;
}

interface Props {
  title: string;
  /** Причина: «Мат», «Соперник сдался». */
  detail?: string;
  /** «16 ходов · 5+0». */
  meta?: string;
  /** Рейтинг и его изменение — только у партии на рейтинг. */
  rating?: ReactNode;
  /** Новый монстр в альбоме. */
  reward?: ReactNode;
  /** Нет — партия отменена: смотреть и разбирать нечего, шаг один. */
  summary?: GameEndSummary;
  /** Реванш рядом с «Итоги и разбор» на первом шаге: одна кнопка, при нужде с пояснением (`RematchChip`). */
  rematch?: ReactNode;
  /** Что дальше, под разбором: реванш, новая партия, «Добавить в друзья». */
  children: ReactNode;
}

const openEnd = () => useResultView.getState().setFull(true);
const backToBoard = () => useResultView.getState().setFull(false);

/**
 * Конец партии в два шага (CHE-245, CHE-287). Сначала карточка рядом с доской: итог, причина, «Итоги и разбор»
 * и реванш; доска, ходы и плашки открыты. Потом «Итог партии»: результат, точность, разбор.
 */
export function GameEnd(props: Props) {
  const phone = usePhone();
  const full = useResultView((s) => s.full);
  if (!props.summary) return phone ? <EndScreen {...props} phone /> : <AbortedCard {...props} />;
  return full ? <EndScreen {...props} phone={phone} /> : <EndStep {...props} />;
}

/** Фокус — на главную кнопку шага: Enter ведёт дальше, клавиатура не теряется. */
function usePrimaryFocus() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('.btn.primary')?.focus({ preventScroll: true });
  }, []);
  return ref;
}

function EndStep({ title, detail, summary, rematch }: Props) {
  const ref = usePrimaryFocus();
  const canReview = useReviewStore((s) => s.game !== null);
  const { me, result } = summary!;
  const tone = me === null || result === '1/2-1/2' ? '' : (result === '1-0') === (me === 'w') ? ' win' : ' loss';
  // О мате игроку — одной фразой: «Мат! Вы победили».
  const mate = detail === 'Мат' && tone !== '';
  return (
    <div ref={ref} className={`end-step${tone}`} role="dialog" aria-label="Партия окончена">
      <p>
        <b>{mate ? `Мат! Вы ${tone === ' win' ? 'победили' : 'проиграли'}` : title}</b>
        {detail && !mate && <span>{detail}</span>}
      </p>
      <div className="end-step-acts">
        <button type="button" className="btn primary" onClick={openEnd}>
          {canReview ? 'Итоги и разбор' : 'Итоги'}
        </button>
        {rematch}
      </div>
    </div>
  );
}

function AbortedCard({ title, detail, meta, children }: Props) {
  const ref = usePrimaryFocus();
  return (
    <div ref={ref} className="end-step" role="dialog" aria-label="Итог партии">
      <p>
        <b>{title}</b>
        <span>{[detail, meta].filter(Boolean).join(' · ')}</span>
      </p>
      <div className="end-step-acts">{children}</div>
    </div>
  );
}

function EndScreen({ title, detail, meta, rating, reward, summary, children, phone }: Props & { phone: boolean }) {
  const ref = usePrimaryFocus();
  const spent = useMoveCheck((s) => checksCost(s.slots.w.checks.length) + checksCost(s.slots.b.checks.length));
  const canReturn = summary !== undefined;
  useEffect(() => {
    if (!canReturn) return;
    const onKey = (e: KeyboardEvent) => {
      // Esc поверх другого окна (профиль, альбом) закрывает только его.
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      backToBoard();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canReturn]);
  return (
    <div ref={ref} className={phone ? 'end ph-end' : 'end'} role="dialog" aria-label="Итог партии">
      {phone ? (
        <>
          <header className="ph-head">
            {summary && (
              <button type="button" className="ph-head-btn" aria-label="К доске" onClick={backToBoard}>
                <BackIcon size={24} />
              </button>
            )}
            <p className="ph-head-title">Итог партии</p>
            <HomeButton />
          </header>
          <FriendNotices />
        </>
      ) : (
        <button type="button" className="btn ghost end-back" title="К доске (Esc)" onClick={backToBoard}>
          <BackIcon />
          К доске
        </button>
      )}
      <div className="end-body">
        <section className="end-result" aria-label="Результат">
          <h2>{title}</h2>
          <p>{[detail, meta].filter(Boolean).join(' · ')}</p>
          {(rating || (summary && spent > 0)) && (
            <div className="end-stats">
              {rating}
              {spent > 0 && (
                <div className="end-brains" data-testid="end-brains">
                  <img src="/assets/theme/monsters/brain-icon.png" alt="" width={24} height={24} draggable={false} />
                  <span>
                    <b>−{spent}</b> за проверки
                  </span>
                </div>
              )}
            </div>
          )}
        </section>
        {reward}
        {summary && <Accuracy {...summary} />}
        {summary && <ReviewStart />}
        <div className="acts">{children}</div>
      </div>
    </div>
  );
}

function HomeButton() {
  const router = useRouter();
  return (
    <button type="button" className="ph-head-btn" aria-label="На главную" onClick={() => router.push('/')}>
      <HomeIcon />
    </button>
  );
}

/** Точность обоих цветов; считать не по чему или не вышло — «—» и причина у каждого своя. */
function Accuracy({ players, me, result }: GameEndSummary) {
  const review = useReviewStore();
  const winner: Color | null = result === '1-0' ? 'w' : result === '0-1' ? 'b' : null;
  // Как и в партии: я — первым, соперник — вторым.
  const order: Color[] = me === 'b' ? ['b', 'w'] : ['w', 'b'];
  return (
    <section className="end-accuracy" aria-labelledby="end-accuracy-h">
      <h3 id="end-accuracy-h">Точность</h3>
      <div className="end-players">
        {order.map((c) => {
          const { value, reason } = accuracyView(review, c);
          return (
            <div key={c} className={`end-player${winner === c ? ' won' : ''}`}>
              <ReviewAvatar avatar={players[c].avatar} size={64} />
              <b>{players[c].name}</b>
              <span className="end-side">{SIDE_NAME[c]}</span>
              <span className="end-acc" role="group" aria-label={`Точность · ${SIDE_NAME[c]}`} data-testid={`end-accuracy-${c}`}>
                {value ?? <span className="skel" role="img" aria-label="считаем" />}
              </span>
              {reason && (
                <span className="end-why" data-testid={`end-accuracy-why-${c}`}>
                  {reason}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Начало разбора: кнопка и готов ли он; у короткой партии — почему его нет. */
function ReviewStart() {
  const can = useReviewStore((s) => s.game !== null);
  const status = useReviewStore((s) => s.status);
  if (!can) {
    return (
      <section className="end-review" aria-label="Разбор">
        <p className="end-no-review">Партия слишком короткая. Разбор доступен со второго хода белых.</p>
      </section>
    );
  }
  return (
    <section className="end-review" aria-label="Разбор">
      <button type="button" className="btn primary block" onClick={() => useReviewStore.getState().openReview()}>
        Разобрать партию
      </button>
      <p className="end-review-note" aria-live="polite">
        {status === 'loading' && <span className="spin" aria-hidden />}
        {status === 'done' ? 'Разбор готов' : status === 'error' ? 'Разбор не удался, его можно повторить' : 'Разбор уже готовится'}
      </p>
    </section>
  );
}
