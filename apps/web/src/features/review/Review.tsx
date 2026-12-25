'use client';

import { openingTimeline, type OpeningStep } from '@chess/chess-core';
import type { Color, Game } from '@chess/contract';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { squareToView } from '@/components/board/game/coords';
import { useBoardStore } from '@/components/board/game/boardStore';
import { PanelBody, PanelFoot } from '@/components/layout/AppShell';
import { usePhone } from '@/components/layout/usePhone';
import { FirstIcon, LastIcon, NextIcon, PrevIcon, ShareIcon } from '@/components/ui/icons';
import { AnalysisBlock, Duel, formatOpeningChain, MissedMoveCard, ReviewChips, ReviewMoveList } from './blocks';
import { cardSubject } from './card';
import { reviewHeadline, shareText } from './model';
import { EvalBar } from './EvalBar';
import { BestArrow, RateMark, type ReviewPlayer } from './parts';
import { FinishedCard, type ReviewExit } from './FinishedCard';
import { PhoneMoves, PhoneSummary } from './PhoneReview';
import { exitReview, useReviewKeys, useReviewRetryInput, useVariationInput } from './hooks';
import { useMoveCard, useReviewNav, useReviewStep } from './moveCard';
import { useReviewStore } from './reviewStore';
import { ShareModal } from './ShareModal';
import { useVariation } from './variation';
import { useVariationOn, VariationBoardMark, VariationCard } from './VariationCard';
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
 * У своей ошибки шаг показывает не больше одной стрелки (CHE-253).
 */
export function ReviewBoardLayer() {
  const open = useReviewStore((s) => s.open);
  const previewLine = useReviewStore((s) => s.previewLine);
  const orientation = useBoardStore((s) => s.orientation);
  const { p, v, punishment, ply, moveShown, showReply, showBest } = useReviewStep();
  const variation = useVariationOn();
  if (!open) return null;
  if (variation) {
    return (
      <>
        <EvalBar />
        <VariationBoardMark />
      </>
    );
  }
  if (!p || !v || previewLine) return <EvalBar />;
  const to = squareToView(p.to, orientation);
  const rate = v.badge.rate;
  return (
    <>
      <EvalBar />
      {/* Клетка доски — тёплая подсветка как у последнего хода (CHE-84: цвета классов только на бейджах). */}
      {moveShown && <style>{`.board-box .cb-sq[data-square="${p.to}"]::before{background:var(--color-move-last)}`}</style>}
      <div className="rv-layer" data-testid="review-layer" data-rate={moveShown ? rate : undefined} data-square={moveShown ? p.to : undefined}>
        {showReply && punishment && <BestArrow from={punishment.replyArrow[0]} to={punishment.replyArrow[1]} orientation={orientation} variant="danger" />}
        {showBest && v.arrow && <BestArrow from={v.arrow[0]} to={v.arrow[1]} orientation={orientation} />}
        {moveShown && (
          <div className="rv-sq-badge" style={{ left: `${to.col * 12.5}%`, top: `${to.row * 12.5}%` }}>
            <RateMark key={`${ply}`} rate={rate} mark={v.badge.mark} cls={v.classification} />
          </div>
        )}
      </div>
    </>
  );
}

/** Карточка хода: чей ход или какой шаг своей ошибки, оценка, объяснение и кнопка шага. */
function CurrentMove({ players, openingStep }: { players: Record<Color, ReviewPlayer>; openingStep: OpeningStep | null }) {
  const previewLine = useReviewStore((s) => s.previewLine);
  const notation = useSettings((s) => s.notation);
  const card = useMoveCard(players, openingStep, 'Нажимайте «Дальше» или выберите ход в списке.');
  const { verdict: v, action } = card;
  const store = useReviewStore.getState();
  return (
    <div className="rv-cur" data-rate={v?.badge.rate} aria-live="polite" data-testid="review-current">
      <div className={`rv-cur-top${v ? '' : ' plain'}`}>
        {v && <RateMark rate={v.badge.rate} mark={v.badge.mark} cls={v.classification} />}
        <div className="rv-cur-text">
          {card.over && (
            <div className="rv-cur-over" data-testid="review-who">
              {card.over}
            </div>
          )}
          <div className={`l1${card.phrase ? ' phrase' : ''}`}>{card.title}</div>
          {card.why && (
            <div className="rv-cur-why" data-testid="review-why">
              {card.why}
            </div>
          )}
          {card.better && (
            <div className="l2">
              <span className="arr" aria-hidden />
              Лучше было <b>{card.better}</b>
            </div>
          )}
          {card.note && <div className="l2">{card.note}</div>}
          {card.opening && (
            <div className="rv-cur-opening" data-testid="review-opening-step">
              {card.opening}
            </div>
          )}
        </div>
      </div>
      {previewLine ? (
        <div className="rv-preview-bar" data-testid="review-preview-bar">
          <span className="rv-preview-seq">
            {previewLine.moves.map((m, idx) => (
              <b key={idx} className={idx < previewLine.step ? 'on' : undefined}>
                {formatSan(m.san, notation)}
              </b>
            ))}
          </span>
          <div className="rv-preview-btns">
            <button type="button" className="btn" aria-label="Предыдущий ход продолжения" disabled={previewLine.step <= 0} onClick={() => store.stepPreviewLine(-1)}>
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
        action && (
          <button type="button" className="btn rv-show-line" data-testid={action.testId} onClick={action.run}>
            {action.label} {action.hint}
          </button>
        )
      )}
    </div>
  );
}

/** Кнопки `|<` `<` `>` `>|`; на краях партии крайние неактивны. В своём варианте листают его ходы. */
function NavRow() {
  const cursor = useReviewStore((s) => s.cursor);
  const { atEnd } = useReviewNav();
  const plies = useReviewStore((s) => s.game?.plies.length ?? 0);
  const variation = useVariation();
  const inVariation = variation.base !== null;
  const ply = inVariation ? variation.step : cursor.ply;
  const total = inVariation ? variation.moves.length : plies;
  const last = ply >= total && (inVariation || cursor.step === 'played');
  const what = inVariation ? 'варианта' : 'партии';
  const go = useReviewStore.getState().go;
  return (
    <div className="rv-nav" role="group" aria-label={inVariation ? 'Навигация по варианту' : 'Навигация по ходам'}>
      <button type="button" className="btn" aria-label={`К началу ${what}`} title="К началу (Home)" disabled={ply === 0} onClick={() => go('first')}>
        <FirstIcon />
      </button>
      <button type="button" className="btn" aria-label="Предыдущий ход" title="Предыдущий ход (←)" disabled={ply === 0} onClick={() => go('prev')}>
        <PrevIcon />
      </button>
      <span className="rv-nav-pos" aria-label="Номер хода">
        {ply} / {total}
      </span>
      <button type="button" className="btn" aria-label="Следующий ход" title="Следующий ход (→)" disabled={inVariation ? last : atEnd} onClick={() => go('next')}>
        <NextIcon />
      </button>
      <button type="button" className="btn" aria-label={`К концу ${what}`} title="К концу (End)" disabled={last} onClick={() => go('last')}>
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
  exit,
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
  /** Куда ведёт «Разбор завершён». Без него — «Вернуться к партии», к её итогу; со своим `actions` после завершения не нужны. */
  exit?: ReviewExit;
}) {
  useReviewKeys();
  useReviewRetryInput();
  useVariationInput();
  const viewer = own ? me : null;
  useEffect(() => useReviewStore.getState().setViewer(viewer), [viewer]);
  const nav = useReviewNav();
  const variation = useVariationOn();
  const game = useReviewStore((s) => s.game);
  const ply = useReviewStore((s) => s.cursor.ply);
  const status = useReviewStore((s) => s.status);
  const opening = useReviewStore((s) => s.analysis?.opening);
  const shareOpen = useReviewStore((s) => s.shareOpen);
  const tab = useReviewStore((s) => s.tab);
  const finished = useReviewStore((s) => s.finished) && !variation;
  const leave = exit ?? { label: 'Вернуться к партии', run: exitReview };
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
          <PhoneMoves players={players} openingStep={openingStep} exit={leave} />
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
            {variation ? <VariationCard /> : finished ? <FinishedCard /> : <CurrentMove players={players} openingStep={openingStep} />}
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
          ) : (
            <div className="rv-foot-primary">
              {nav.ownError && !variation && (
                <button type="button" className="btn" data-testid="review-own-error" onClick={() => useReviewStore.getState().toOwnError()}>
                  К моей ошибке ({nav.ownError.index}/{nav.ownError.total})
                </button>
              )}
              <button
                type="button"
                className="btn primary"
                data-testid={variation ? 'variation-back' : finished ? 'review-exit' : 'review-next'}
                onClick={() => {
                  const store = useReviewStore.getState();
                  if (variation) store.stopVariation();
                  else if (finished) leave.run();
                  else if (nav.canFinish) store.finish();
                  else if (nav.atEnd) store.setTab('summary');
                  else store.go('next');
                }}
              >
                {variation ? 'Вернуться к разбору' : finished ? leave.label : nav.canFinish ? 'Завершить разбор' : nav.atEnd ? 'К сводке' : 'Дальше'}
              </button>
              {canShare && !variation && (
                <button
                  ref={shareRef}
                  type="button"
                  className="btn rv-share"
                  disabled={status !== 'done'}
                  title="Поделиться карточкой"
                  aria-label="Поделиться карточкой"
                  onClick={() => useReviewStore.getState().setShareOpen(true)}
                >
                  <ShareIcon />
                </button>
              )}
            </div>
          )}
          {!(finished && exit) && actions}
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
