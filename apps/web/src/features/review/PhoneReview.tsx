'use client';

import type { OpeningStep } from '@chess/chess-core';
import type { Color } from '@chess/contract';
import { useEffect, useRef, type PointerEvent, type ReactNode, type RefObject } from 'react';
import { CloseIcon, NextIcon, PlayLineIcon, PrevIcon, ShareIcon } from '@/components/ui/icons';
import { formatSan } from '@/features/game/notation';
import { useSettings } from '@/features/settings/settingsStore';
import { AnalysisBlock, CLASS_LABEL, Duel, MissedMoveCard, openingStepText, ReviewChips, ReviewMoveList, useVerdict } from './blocks';
import { formatEvalLabel } from './EvalBar';
import { analysisAt, verdictNote, type reviewHeadline } from './model';
import { RateMark, type ReviewPlayer } from './parts';
import { useReviewStore } from './reviewStore';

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
export function PhoneMoves({ openingStep }: { openingStep: OpeningStep | null }) {
  useScrollTop();
  const ply = useReviewStore((s) => s.ply);
  const total = useReviewStore((s) => s.game?.plies.length ?? 0);
  const moments = useReviewStore((s) => s.moments);
  const status = useReviewStore((s) => s.status);
  const line = useReviewStore((s) => s.previewLine);
  const store = useReviewStore.getState();
  // Пока показано продолжение, стрелки листают его, а не партию.
  const back = line ? line.step > 0 : ply > 0;
  const forward = line ? line.step < line.moves.length : ply < total;
  const step = (delta: -1 | 1) => {
    if (line) store.stepPreviewLine(delta);
    else store.go(delta < 0 ? 'prev' : 'next');
  };
  const idx = moments.findIndex((m) => m.ply === ply);
  return (
    <>
      <MoveCard openingStep={openingStep} onStep={step} />
      <div className="ph-more">
        <AnalysisBlock />
        <ReviewChips />
        <ReviewMoveList />
      </div>
      <div className="ph-foot ph-review-bar" role="group" aria-label="Навигация по ходам">
        <button type="button" className="btn" aria-label="Предыдущий ход" disabled={!back} onClick={() => step(-1)}>
          <PrevIcon size={24} />
        </button>
        <button type="button" className="btn" aria-label="Следующий ход" disabled={!forward} onClick={() => step(1)}>
          <NextIcon size={24} />
        </button>
        {status === 'done' && moments.length === 0 ? (
          <button type="button" className="btn primary" onClick={() => store.setTab('summary')}>
            К сводке
          </button>
        ) : (
          <button type="button" className="btn primary" data-testid="review-next-error" disabled={moments.length === 0} onClick={() => store.nextKeyMoment()}>
            Следующий момент
            {moments.length > 0 && <small>{idx >= 0 ? `${idx + 1}/${moments.length}` : moments.length}</small>}
          </button>
        )}
      </div>
    </>
  );
}

function MoveCard({ openingStep, onStep }: { openingStep: OpeningStep | null; onStep: (delta: -1 | 1) => void }) {
  const ply = useReviewStore((s) => s.ply);
  const status = useReviewStore((s) => s.status);
  const line = useReviewStore((s) => s.previewLine);
  const analysis = useReviewStore((s) => s.analysis);
  const notation = useSettings((s) => s.notation);
  const { p, v, punishment } = useVerdict(ply);
  const start = useRef<{ x: number; y: number } | null>(null);
  const store = useReviewStore.getState();
  const san = (text: string) => formatSan(text, notation);
  const evaluation = p ? analysisAt(analysis, ply)?.evalAfter : analysisAt(analysis, 1)?.evalBefore;

  const onUp = (e: PointerEvent) => {
    const from = start.current;
    start.current = null;
    if (!from) return;
    const dx = e.clientX - from.x;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < 1.5 * Math.abs(e.clientY - from.y)) return;
    onStep(dx < 0 ? 1 : -1);
  };

  let title: ReactNode = 'Начальная позиция';
  let text: ReactNode = 'Листайте ходы стрелками или свайпом.';
  if (line) {
    title = 'Продолжение';
    text = (
      <span className="rv-preview-seq" data-testid="review-preview-bar">
        {line.moves.map((m, i) => (
          <b key={i} className={i < line.step ? 'on' : undefined}>
            {san(m.san)}
          </b>
        ))}
      </span>
    );
  } else if (p) {
    title = (
      <>
        <span className="no">{p.no}</span>
        {san(p.san)}
        {v && (
          <span className="word" data-class={v.classification}>
            {CLASS_LABEL[v.classification]}
          </span>
        )}
      </>
    );
    if (!v) text = status === 'error' ? 'Оценки нет: разбор не удался.' : 'Оценка появится, когда движок дойдёт до хода.';
    else
      text = (
        <>
          {punishment && (
            <span className="ph-card-why" data-testid="review-why">
              {punishment.reason}
            </span>
          )}
          {v.arrow && v.bestSan ? (
            <span>
              Лучше было <b>{san(v.bestSan)}</b>
            </span>
          ) : (
            !punishment && <span>{(v.classification === 'book' && openingStepText(openingStep)) || verdictNote(v)}</span>
          )}
        </>
      );
  }
  const canShow = !line && !!punishment && punishment.line.length > 0;
  return (
    <section
      className="ph-card rv-cur"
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
        <p className="l1">{title}</p>
        <p className="ph-card-text">{text}</p>
      </div>
      {evaluation && !line && (
        <span className="ph-card-eval" data-testid="review-eval">
          <span className="visually-hidden">Оценка позиции </span>
          {formatEvalLabel(evaluation)}
        </span>
      )}
      {line ? (
        <button type="button" className="ph-card-btn" aria-label="Вернуться к партии" onClick={() => store.stopPreviewLine()}>
          <CloseIcon size={24} />
        </button>
      ) : (
        canShow && (
          <button type="button" className="ph-card-btn" aria-label="Показать продолжение" data-testid="review-show-line" onClick={() => store.startPreviewLine(punishment!.line)}>
            <PlayLineIcon size={26} />
          </button>
        )
      )}
    </section>
  );
}
