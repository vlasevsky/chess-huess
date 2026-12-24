'use client';

import { openingTimeline, type MoveRate, type OpeningStep } from '@chess/chess-core';
import type { Color, Game } from '@chess/contract';
import { useMemo, useRef, type ReactNode } from 'react';
import { squareToView } from '@/components/board/game/coords';
import { useBoardStore } from '@/components/board/game/boardStore';
import { PanelBody, PanelFoot } from '@/components/layout/AppShell';
import { usePhone } from '@/components/layout/usePhone';
import { FirstIcon, LastIcon, NextIcon, PrevIcon, ShareIcon } from '@/components/ui/icons';
import { AnalysisBlock, CLASS_LABEL, Duel, formatOpeningChain, MissedMoveCard, openingStepText, ReviewChips, ReviewMoveList, useVerdict } from './blocks';
import { cardSubject } from './card';
import { reviewHeadline, shareText, verdictNote } from './model';
import { EvalBar } from './EvalBar';
import { BestArrow, RateMark, type ReviewPlayer } from './parts';
import { PhoneMoves, PhoneSummary } from './PhoneReview';
import { useReviewKeys } from './hooks';
import { useReviewStore } from './reviewStore';
import { ShareModal } from './ShareModal';
import { formatSan } from '@/features/game/notation';
import { useSettings } from '@/features/settings/settingsStore';

/** Строка «Победа · соперник сдался · 28 ходов · 5+0». */
export function useHeadline(me: Color | null) {
  const game = useReviewStore((s) => s.game);
  return game ? reviewHeadline(game.result, game.endReason, me) : null;
}

/**
 * Слой разбора поверх доски (UX/UI §3.4): клетка «куда», бейдж-кружок в её
 * правом верхнем углу, зелёная стрелка лучшего хода и красная стрелка ответа соперника на ошибке.
 */
export function ReviewBoardLayer() {
  const open = useReviewStore((s) => s.open);
  const ply = useReviewStore((s) => s.ply);
  const previewLine = useReviewStore((s) => s.previewLine);
  const orientation = useBoardStore((s) => s.orientation);
  const { p, v, punishment } = useVerdict(ply);
  if (!open) return null;
  if (!p || !v || previewLine) return <EvalBar />;
  const to = squareToView(p.to, orientation);
  const rate = v.badge.rate;
  return (
    <>
      <EvalBar />
      {/* Клетка доски — тёплая подсветка как у последнего хода (CHE-84: цвета классов только на бейджах). */}
      <style>{`.board-box .cb-sq[data-square="${p.to}"]::before{background:var(--color-move-last)}`}</style>
      <div className="rv-layer" data-testid="review-layer" data-rate={rate} data-square={p.to}>
        {punishment && <BestArrow from={punishment.replyArrow[0]} to={punishment.replyArrow[1]} orientation={orientation} variant="danger" />}
        {v.arrow && <BestArrow from={v.arrow[0]} to={v.arrow[1]} orientation={orientation} />}
        <div className="rv-sq-badge" style={{ left: `${to.col * 12.5}%`, top: `${to.row * 12.5}%` }}>
          <RateMark key={`${ply}`} rate={rate} mark={v.badge.mark} cls={v.classification} />
        </div>
      </div>
    </>
  );
}

/** Текущий ход: значок, «22… Qb3 Зевок», объяснение ошибки, «→ Лучше было Na3» и «Показать продолжение». */
function CurrentMove({ openingStep }: { openingStep: OpeningStep | null }) {
  const ply = useReviewStore((s) => s.ply);
  const status = useReviewStore((s) => s.status);
  const previewLine = useReviewStore((s) => s.previewLine);
  const notation = useSettings((s) => s.notation);
  const { p, v, punishment } = useVerdict(ply);
  const stepNote = openingStepText(openingStep);
  const store = useReviewStore.getState();

  let body: ReactNode;
  let rate: MoveRate | undefined;
  if (!p) {
    body = (
      <div>
        <div className="l1">Начальная позиция</div>
        <div className="l2">Листайте ходы или выберите момент на графике.</div>
      </div>
    );
  } else if (!v) {
    body = (
      <div>
        <div className="l1">
          <span className="no">{p.no}</span>
          {formatSan(p.san, notation)}
        </div>
        <div className="l2">{status === 'error' ? 'Оценки нет: разбор не удался.' : 'Оценка появится, когда движок дойдёт до хода.'}</div>
        {stepNote && (
          <div className="rv-cur-opening" data-testid="review-opening-step">
            {stepNote}
          </div>
        )}
      </div>
    );
  } else {
    rate = v.badge.rate;
    const inlineStep = v.classification === 'book' && !v.arrow && stepNote;
    body = (
      <>
        <div className="rv-cur-top">
          <RateMark rate={v.badge.rate} mark={v.badge.mark} cls={v.classification} />
          <div className="rv-cur-text">
            <div className="l1">
              <span className="no">{p.no}</span>
              {formatSan(p.san, notation)}
              <span className="word" data-class={v.classification}>
                {CLASS_LABEL[v.classification]}
              </span>
            </div>
            {punishment && (
              <div className="rv-cur-why" data-testid="review-why">
                {punishment.reason}
              </div>
            )}
            <div className="l2">
              {v.arrow && v.bestSan ? (
                <>
                  <span className="arr" aria-hidden />
                  Лучше было <b>{formatSan(v.bestSan, notation)}</b>
                </>
              ) : inlineStep ? (
                <span className="rv-cur-opening" data-testid="review-opening-step">
                  {stepNote}
                </span>
              ) : !punishment ? (
                verdictNote(v)
              ) : null}
            </div>
            {!inlineStep && stepNote && (
              <div className="rv-cur-opening" data-testid="review-opening-step">
                {stepNote}
              </div>
            )}
          </div>
        </div>
        {punishment && punishment.line.length > 0 && (
          previewLine ? (
            <div className="rv-preview-bar" data-testid="review-preview-bar">
              <span className="rv-preview-seq">
                {previewLine.moves.map((m, idx) => (
                  <b key={idx} className={idx < previewLine.step ? 'on' : undefined}>
                    {formatSan(m.san, notation)}
                  </b>
                ))}
              </span>
              <div className="rv-preview-btns">
                <button
                  type="button"
                  className="btn"
                  aria-label="Предыдущий ход продолжения"
                  disabled={previewLine.step <= 0}
                  onClick={() => store.stepPreviewLine(-1)}
                >
                  <PrevIcon />
                </button>
                <button
                  type="button"
                  className="btn"
                  aria-label="Следующий ход продолжения"
                  disabled={previewLine.step >= previewLine.moves.length}
                  onClick={() => store.stepPreviewLine(1)}
                >
                  <NextIcon />
                </button>
                <button type="button" className="btn" onClick={() => store.stopPreviewLine()}>
                  К партии
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="btn rv-show-line"
              data-testid="review-show-line"
              onClick={() => store.startPreviewLine(punishment.line)}
            >
              Показать продолжение ({punishment.line.slice(0, 3).map((m) => formatSan(m.san, notation)).join(' ')})
            </button>
          )
        )}
      </>
    );
  }
  return (
    <div className={`rv-cur${rate ? '' : ' none'}`} data-rate={rate} aria-live="polite" data-testid="review-current">
      {body}
    </div>
  );
}

/** Кнопки `|<` `<` `>` `>|`; на краях партии крайние неактивны. */
function NavRow() {
  const ply = useReviewStore((s) => s.ply);
  const total = useReviewStore((s) => s.game?.plies.length ?? 0);
  const go = useReviewStore.getState().go;
  return (
    <div className="rv-nav" role="group" aria-label="Навигация по ходам">
      <button type="button" className="btn" aria-label="К началу партии" title="К началу (Home)" disabled={ply === 0} onClick={() => go('first')}>
        <FirstIcon />
      </button>
      <button type="button" className="btn" aria-label="Предыдущий ход" title="Предыдущий ход (←)" disabled={ply === 0} onClick={() => go('prev')}>
        <PrevIcon />
      </button>
      <span className="rv-nav-pos" aria-label="Номер хода">
        {ply} / {total}
      </span>
      <button type="button" className="btn" aria-label="Следующий ход" title="Следующий ход (→)" disabled={ply >= total} onClick={() => go('next')}>
        <NextIcon />
      </button>
      <button type="button" className="btn" aria-label="К концу партии" title="К концу (End)" disabled={ply >= total} onClick={() => go('last')}>
        <LastIcon />
      </button>
    </div>
  );
}

/**
 * Панель разбора (docs/design/review.md): заголовок и итог, сравнение игроков, график,
 * текущий ход, навигация; в подвале «Поделиться карточкой» и действия режима.
 */
export function ReviewPanel({
  players,
  me,
  own = true,
  meta,
  ratingChange = null,
  actions,
}: {
  players: Record<Color, ReviewPlayer>;
  /** Мой цвет; null — на одном экране или зритель. */
  me: Color | null;
  /** `false` — чужая партия: `me` только сторона, с которой на неё смотрят. */
  own?: boolean;
  /** «28 ходов · 5+0». */
  meta: string;
  /** Рейтинг до и после — только у партии на рейтинг. */
  ratingChange?: Game['ratingChange'];
  /** Под «Поделиться»: ряд «Реванш / Новая партия» или состояние реванша онлайн. */
  actions: ReactNode;
}) {
  useReviewKeys();
  const game = useReviewStore((s) => s.game);
  const ply = useReviewStore((s) => s.ply);
  const status = useReviewStore((s) => s.status);
  const moments = useReviewStore((s) => s.moments);
  const opening = useReviewStore((s) => s.analysis?.opening);
  const shareOpen = useReviewStore((s) => s.shareOpen);
  const tab = useReviewStore((s) => s.tab);
  const headline = useHeadline(me);
  const shareRef = useRef<HTMLButtonElement>(null);
  const phone = usePhone();
  // После поражения делиться нечем (CHE-233).
  const canShare = game !== null && cardSubject(game.result, me) !== null;

  const timeline = useMemo(
    () => (game ? openingTimeline(game.plies.map((p) => p.fenAfter)) : null),
    [game],
  );
  // В шапке всегда показываем итоговый дебют партии, чтобы название не прыгало при листании ходов.
  const shownChain = timeline?.chain ?? [];
  const openingText = formatOpeningChain(shownChain.length > 0 ? shownChain : opening ? [opening] : []);
  const openingStep = ply > 0 ? (timeline?.steps.get(ply) ?? null) : null;
  const momentIdx = moments.findIndex((m) => m.ply === ply);

  const shareModal = shareOpen && canShare && (
    <ShareModal
      players={players}
      me={me}
      meta={meta}
      ratingChange={ratingChange}
      text={game && shareText(game, own ? me : null, players[me === 'w' ? 'b' : 'w'].name)}
      onClose={() => {
        useReviewStore.getState().setShareOpen(false);
        shareRef.current?.focus();
      }}
    />
  );

  // Телефон стоя (CHE-245): сводка и ходы — два экрана, переход между ними — «Начать разбор» и «Назад».
  if (phone) {
    return (
      <>
        {tab === 'summary' ? (
          <PhoneSummary
            headline={headline}
            meta={meta}
            opening={openingText}
            players={players}
            me={me}
            shareRef={canShare ? shareRef : null}
            actions={actions}
          />
        ) : (
          <PhoneMoves openingStep={openingStep} />
        )}
        {shareModal}
      </>
    );
  }

  return (
    <>
      <PanelBody>
        <div>
          <h1 className="h2">Разбор партии</h1>
          {headline && (
            <p className="rv-sub">
              <b>{headline.lead}</b>
              {[headline.reason, meta].filter(Boolean).map((t) => ` · ${t}`)}
            </p>
          )}
          {openingText && (
            <p className="rv-sub rv-opening" data-testid="review-opening">
              {openingText}
            </p>
          )}
        </div>
        <div className="rv-tabs" role="tablist" aria-label="Режим разбора">
          <button
            type="button"
            role="tab"
            className={`rv-tab${tab === 'summary' ? ' on' : ''}`}
            aria-selected={tab === 'summary'}
            onClick={() => useReviewStore.getState().setTab('summary')}
          >
            Сводка
          </button>
          <button
            type="button"
            role="tab"
            className={`rv-tab${tab === 'moves' ? ' on' : ''}`}
            aria-selected={tab === 'moves'}
            onClick={() => useReviewStore.getState().setTab('moves')}
          >
            По ходам
          </button>
        </div>
        {tab === 'summary' ? (
          <>
            <AnalysisBlock />
            <MissedMoveCard me={me} />
            <Duel players={players} />
          </>
        ) : (
          <>
            <AnalysisBlock />
            <ReviewChips />
            <ReviewMoveList />
            <CurrentMove openingStep={openingStep} />
            <NavRow />
          </>
        )}
      </PanelBody>
      <PanelFoot>
        <div className="rv-foot">
          {tab === 'summary' ? (
            <button
              type="button"
              className="btn primary block"
              data-testid="review-start"
              onClick={() => useReviewStore.getState().startReview()}
            >
              Начать разбор
            </button>
          ) : moments.length > 0 ? (
            <div className="rv-foot-primary">
              <button
                type="button"
                className="btn primary block"
                data-testid="review-next-error"
                onClick={() => useReviewStore.getState().nextKeyMoment()}
              >
                Следующий момент{momentIdx >= 0 ? ` (${momentIdx + 1}/${moments.length})` : ` (${moments.length})`}
              </button>
              {canShare && (
                <button
                  ref={shareRef}
                  type="button"
                  className="btn"
                  disabled={status !== 'done'}
                  title="Поделиться карточкой"
                  aria-label="Поделиться карточкой"
                  onClick={() => useReviewStore.getState().setShareOpen(true)}
                >
                  <ShareIcon />
                </button>
              )}
            </div>
          ) : canShare && (
            <button
              ref={shareRef}
              type="button"
              className="btn primary block"
              disabled={status !== 'done'}
              onClick={() => useReviewStore.getState().setShareOpen(true)}
            >
              <ShareIcon />
              Поделиться карточкой
            </button>
          )}
          {actions}
        </div>
      </PanelFoot>
      {shareModal}
    </>
  );
}

/** Есть ли разбор у законченной партии (короткая партия — нет, docs/design/review.md). */
export function useCanReview(): boolean {
  return useReviewStore((s) => s.game !== null);
}

/** «Разобрать партию» — главная кнопка карточки итога. Разбора нет — кнопки нет. */
export function ReviewButton() {
  const can = useCanReview();
  if (!can) return null;
  return (
    <button type="button" className="btn primary block" onClick={() => useReviewStore.getState().openReview()}>
      Разобрать партию
    </button>
  );
}

/** Строка под кнопками итога: разбор считается в фоне. */
export function ReviewNote() {
  const can = useCanReview();
  const status = useReviewStore((s) => s.status);
  if (!can) return null;
  return (
    <p className="rv-bg-note" aria-live="polite">
      {status === 'loading' && <span className="spin" aria-hidden />}
      {status === 'done' ? 'Разбор готов' : status === 'error' ? 'Разбор не удался, его можно повторить' : 'Разбор уже готовится'}
    </p>
  );
}
