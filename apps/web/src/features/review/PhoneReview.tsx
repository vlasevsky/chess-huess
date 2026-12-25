'use client';

import type { OpeningStep } from '@chess/chess-core';
import type { Color } from '@chess/contract';
import { useEffect, useRef, type PointerEvent, type ReactNode, type RefObject } from 'react';
import { CloseIcon, NextIcon, PlayLineIcon, PrevIcon, ShareIcon } from '@/components/ui/icons';
import { formatSan } from '@/features/game/notation';
import { useSettings } from '@/features/settings/settingsStore';
import { AnalysisBlock, Duel, MissedMoveCard, ReviewChips, ReviewMoveList } from './blocks';
import { formatEvalLabel } from './EvalBar';
import { FinishedCard, type ReviewExit } from './FinishedCard';
import { boardPly } from './cursor';
import { analysisAt, type reviewHeadline } from './model';
import { useMoveCard, useReviewNav } from './moveCard';
import { RateMark, type ReviewPlayer } from './parts';
import { useReviewStore } from './reviewStore';
import { useVariation } from './variation';
import { VariationCard } from './VariationCard';

/** Экран открывается с начала: сводку могли прокрутить. */
function useScrollTop() {
  useEffect(() => {
    if (window.scrollY > 0) window.scrollTo(0, 0);
  }, []);
}

/** Сводка разбора на телефоне (CHE-245): отдельный экран без доски, «Начать разбор» закреплена внизу. */
export function PhoneSummary({
  headline,
  meta,
  opening,
  players,
  me,
  shareRef,
  actions,
}: {
  headline: ReturnType<typeof reviewHeadline> | null;
  meta: string;
  opening: string;
  players: Record<Color, ReviewPlayer>;
  me: Color | null;
  /** null — карточки нет (поражение). */
  shareRef: RefObject<HTMLButtonElement | null> | null;
  actions: ReactNode;
}) {
  useScrollTop();
  const status = useReviewStore((s) => s.status);
  return (
    <>
      <div className="ph-summary">
        <div className="ph-summary-head">
          {headline && <h2>{headline.lead}</h2>}
          <p>{[headline?.reason, meta].filter(Boolean).join(' · ')}</p>
        </div>
        <Duel players={players} />
        <AnalysisBlock />
        <MissedMoveCard me={me} />
        {opening && (
          <p className="rv-sub ph-summary-opening" data-testid="review-opening">
            {opening}
          </p>
        )}
        <div className="ph-summary-more">
          {shareRef && (
            <button ref={shareRef} type="button" className="btn block" disabled={status !== 'done'} onClick={() => useReviewStore.getState().setShareOpen(true)}>
              <ShareIcon />
              Поделиться карточкой
            </button>
          )}
          {actions}
        </div>
      </div>
      <div className="ph-foot">
        <button type="button" className="btn primary block" data-testid="review-start" onClick={() => useReviewStore.getState().startReview()}>
          Начать разбор
        </button>
      </div>
    </>
  );
}

/** Сдвиг пальца (px), после которого касание карточки — листание, а не случайное движение. */
const SWIPE_PX = 40;

/**
 * Разбор по ходам на телефоне (CHE-245): доска, карточка хода и панель видны вместе, график и список — ниже.
 * Высота карточки постоянная: при листании доска не прыгает.
 */
export function PhoneMoves({ players, openingStep, exit }: { players: Record<Color, ReviewPlayer>; openingStep: OpeningStep | null; exit: ReviewExit }) {
  useScrollTop();
  const cursor = useReviewStore((s) => s.cursor);
  const { atEnd, canFinish, ownError } = useReviewNav();
  const finished = useReviewStore((s) => s.finished);
  const line = useReviewStore((s) => s.previewLine);
  const store = useReviewStore.getState();
  // Пока показано продолжение, «‹» и «Дальше» листают его; после последнего хода линии идём дальше по партии.
  const variation = useVariation();
  const lineLeft = line !== null && line.step < line.moves.length;
  const done = atEnd && !lineLeft;
  const step = (delta: -1 | 1) => {
    if (line && delta < 0) return line.step > 1 ? store.stepPreviewLine(-1) : store.stopPreviewLine();
    if (lineLeft) return store.stepPreviewLine(1);
    store.go(delta < 0 ? 'prev' : 'next');
  };
  if (variation.base) {
    return (
      <>
        <VariationCard phone />
        <PhoneMore />
        <div className="ph-foot ph-review-bar" role="group" aria-label="Навигация по варианту">
          <button type="button" className="btn ph-nav" aria-label="Предыдущий ход" disabled={variation.step === 0} onClick={() => store.go('prev')}>
            <PrevIcon size={24} />
          </button>
          <button type="button" className="btn ph-nav" aria-label="Следующий ход" disabled={variation.step >= variation.moves.length} onClick={() => store.go('next')}>
            <NextIcon size={24} />
          </button>
          <button type="button" className="btn primary" data-testid="variation-back" onClick={() => store.stopVariation()}>
            Вернуться к разбору
          </button>
        </div>
      </>
    );
  }
  if (finished) {
    return (
      <>
        <FinishedCard phone />
        <PhoneMore />
        <div className="ph-foot ph-review-bar" role="group" aria-label="Разбор завершён">
          <button type="button" className="btn ph-nav" aria-label="Предыдущий ход" onClick={() => store.go('prev')}>
            <PrevIcon size={24} />
          </button>
          <button type="button" className="btn primary" data-testid="review-exit" onClick={exit.run}>
            {exit.label}
          </button>
        </div>
      </>
    );
  }
  return (
    <>
      <MoveCard players={players} openingStep={openingStep} onStep={step} />
      <PhoneMore />
      <div className="ph-foot ph-review-bar" role="group" aria-label="Навигация по ходам">
        <button type="button" className="btn ph-nav" aria-label="Предыдущий ход" disabled={!line && cursor.ply === 0} onClick={() => step(-1)}>
          <PrevIcon size={24} />
        </button>
        {ownError && (
          <button type="button" className="btn" data-testid="review-own-error" onClick={() => store.toOwnError()}>
            К моей ошибке <small>({ownError.index}/{ownError.total})</small>
          </button>
        )}
        {done ? (
          <button type="button" className="btn primary" data-testid="review-next" onClick={() => (canFinish ? store.finish() : store.setTab('summary'))}>
            {canFinish ? 'Завершить разбор' : 'К сводке'}
          </button>
        ) : (
          <button type="button" className="btn primary" data-testid="review-next" onClick={() => step(1)}>
            Дальше
          </button>
        )}
      </div>
    </>
  );
}

/** Под карточкой, прокруткой: график, чипы и список ходов партии. */
function PhoneMore() {
  return (
    <div className="ph-more">
      <AnalysisBlock />
      <ReviewChips />
      <ReviewMoveList />
    </div>
  );
}

function MoveCard({
  players,
  openingStep,
  onStep,
}: {
  players: Record<Color, ReviewPlayer>;
  openingStep: OpeningStep | null;
  onStep: (delta: -1 | 1) => void;
}) {
  const ply = useReviewStore((s) => boardPly(s.cursor));
  const line = useReviewStore((s) => s.previewLine);
  const analysis = useReviewStore((s) => s.analysis);
  const notation = useSettings((s) => s.notation);
  const card = useMoveCard(players, openingStep, 'Нажимайте «Дальше» или листайте свайпом.');
  const { verdict: v, action } = card;
  const start = useRef<{ x: number; y: number } | null>(null);
  const store = useReviewStore.getState();
  const evaluation = ply > 0 ? analysisAt(analysis, ply)?.evalAfter : analysisAt(analysis, 1)?.evalBefore;

  const onUp = (e: PointerEvent) => {
    const from = start.current;
    start.current = null;
    if (!from) return;
    const dx = e.clientX - from.x;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < 1.5 * Math.abs(e.clientY - from.y)) return;
    onStep(dx < 0 ? 1 : -1);
  };

  return (
    <section
      className={`ph-card rv-cur${v && !line ? '' : ' plain'}${action?.primary && !line ? ' with-act' : ''}`}
      data-rate={v?.badge.rate}
      data-testid="review-current"
      aria-label="Текущий ход"
      onPointerDown={(e) => {
        start.current = e.isPrimary && !(e.target as Element).closest('button') ? { x: e.clientX, y: e.clientY } : null;
      }}
      onPointerUp={onUp}
      onPointerCancel={() => {
        start.current = null;
      }}
    >
      {v && !line && <RateMark rate={v.badge.rate} mark={v.badge.mark} cls={v.classification} />}
      <div className="ph-card-main" aria-live="polite">
        {line ? (
          <>
            <p className="l1">Продолжение</p>
            <p className="ph-card-text">
              <span className="rv-preview-seq" data-testid="review-preview-bar">
                {line.moves.map((m, i) => (
                  <b key={i} className={i < line.step ? 'on' : undefined}>
                    {formatSan(m.san, notation)}
                  </b>
                ))}
              </span>
            </p>
          </>
        ) : (
          <>
            {card.over && (
              <p className="rv-cur-over" data-testid="review-who">
                {card.over}
              </p>
            )}
            <p className={`l1${card.phrase ? ' phrase' : ''}`}>{card.title}</p>
            <p className="ph-card-text">
              {card.why && (
                <span className="ph-card-why" data-testid="review-why">
                  {card.why}
                </span>
              )}
              {card.better && (
                <span>
                  Лучше было <b>{card.better}</b>
                </span>
              )}
              {(card.note ?? (v?.classification === 'book' ? card.opening : null)) && <span>{card.note ?? card.opening}</span>}
            </p>
          </>
        )}
      </div>
      {evaluation && !line && !action?.primary && (
        <span className="ph-card-eval" data-testid="review-eval">
          <span className="visually-hidden">Оценка позиции </span>
          {formatEvalLabel(evaluation)}
        </span>
      )}
      {line ? (
        <button type="button" className="ph-card-btn" aria-label="Вернуться к партии" onClick={() => store.stopPreviewLine()}>
          <CloseIcon size={24} />
        </button>
      ) : action?.primary ? (
        <button type="button" className="btn ph-card-act" data-testid={action.testId} onClick={action.run}>
          {action.label}
        </button>
      ) : (
        action && (
          <button type="button" className="ph-card-btn" aria-label={action.label} data-testid={action.testId} onClick={action.run}>
            <PlayLineIcon size={26} />
          </button>
        )
      )}
    </section>
  );
}
