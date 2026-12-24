'use client';

import { MOVE_BADGE, openingTimeline, type MoveRate, type OpeningStep } from '@chess/chess-core';
import type { Color, MoveClass, OpeningInfo } from '@chess/contract';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { squareToView } from '@/components/board/game/coords';
import { useBoardStore } from '@/components/board/game/boardStore';
import { PanelBody, PanelFoot } from '@/components/layout/AppShell';
import { AlertIcon, FirstIcon, LastIcon, NextIcon, PrevIcon, RetryIcon, ShareIcon } from '@/components/ui/icons';
import { analysisAt, CLASS_TOOLTIP, plyVerdict, punishmentOf, reviewHeadline, shareText, verdictNote, type PlyVerdict, type PunishmentInfo, type ReviewPly } from './model';
import { EvalBar } from './EvalBar';
import { BestArrow, EvalGraph, formatAccuracy, RateMark, ReviewAvatar, SIDE_NAME, useGraphDots, type ReviewPlayer } from './parts';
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

/** Полуход с оценкой и объяснением наказания (если это ошибка). */
function useVerdict(ply: number): { p: ReviewPly | null; v: PlyVerdict | null; punishment: PunishmentInfo | null } {
  const game = useReviewStore((s) => s.game);
  const analysis = useReviewStore((s) => s.analysis);
  const notation = useSettings((s) => s.notation);
  return useMemo(() => {
    const p = game?.plies[ply - 1] ?? null;
    const a = analysisAt(analysis, ply);
    const nextA = analysisAt(analysis, ply + 1);
    const v = p ? plyVerdict(p, a) : null;
    const punishment = p ? punishmentOf(p, a, nextA, (san) => formatSan(san, notation)) : null;
    return { p, v, punishment };
  }, [game, analysis, ply, notation]);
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

/** Сводка всех 11 классов ходов в разборе (CHE-97): белые слева, чёрные справа. */
const CATS: { cls: MoveClass; label: string }[] = [
  { cls: 'brilliant', label: 'Блестящие' },
  { cls: 'great', label: 'Великолепные' },
  { cls: 'best', label: 'Лучшие' },
  { cls: 'excellent', label: 'Отличные' },
  { cls: 'good', label: 'Хорошие' },
  { cls: 'book', label: 'Книжные' },
  { cls: 'inaccuracy', label: 'Неточности' },
  { cls: 'miss', label: 'Промахи' },
  { cls: 'mistake', label: 'Ошибки' },
  { cls: 'blunder', label: 'Зевки' },
  { cls: 'forced', label: 'Вынужденные' },
];

/** Карточка главного упущенного хода (вкладка «Сводка»): клик открывает ход в пошаговом разборе. */
function MissedMoveCard({ me }: { me: Color | null }) {
  const summary = useReviewStore((s) => s.summary);
  const notation = useSettings((s) => s.notation);
  if (!summary) return null;
  const side: Color = me && summary[me].mainMiss ? me : summary.w.mainMiss ? 'w' : 'b';
  const miss = summary[side].mainMiss;
  if (!miss) return null;
  const moveNo = `${Math.ceil(miss.ply / 2)}${side === 'w' ? '.' : '…'}`;
  return (
    <button
      type="button"
      className="rv-miss-card"
      data-testid="review-miss-card"
      onClick={() => useReviewStore.getState().setPly(miss.ply)}
    >
      <div className="rv-miss-head">
        <span className="rv-miss-tag">Главный упущенный момент</span>
      </div>
      <div className="rv-miss-row">
        <span className="rv-miss-side" aria-hidden>
          {side === 'w' ? '♔' : '♚'}
        </span>
        <div className="rv-miss-text">
          <b>
            Ход {moveNo} {formatSan(miss.san, notation)}
          </b>
          <small>Нажмите, чтобы перейти к этому ходу в разборе</small>
        </div>
        <span className="rv-miss-arrow" aria-hidden>
          ›
        </span>
      </div>
    </button>
  );
}

/** Точные русские названия всех 11 классов ходов для карточки текущего хода. */
const CLASS_LABEL: Record<MoveClass, string> = {
  brilliant: 'Блестящий',
  great: 'Великолепный',
  best: 'Лучший',
  excellent: 'Отличный',
  good: 'Хороший',
  book: 'Книжный',
  inaccuracy: 'Неточность',
  miss: 'Промах',
  mistake: 'Ошибка',
  blunder: 'Зевок',
  forced: 'Вынужденный',
};

/** Сравнение игроков: контрастные плашки точности и 11 классов ходов (без титулов, они — на карточке «Поделиться»). */
function Duel({ players }: { players: Record<Color, ReviewPlayer> }) {
  const status = useReviewStore((s) => s.status);
  const summary = useReviewStore((s) => s.summary);
  const col = (c: Color) => {
    const s = summary?.[c];
    return (
      <div className={`rv-pl ${c}`} data-testid={`review-${c}`}>
        <div className="who">
          <ReviewAvatar avatar={players[c].avatar} size={28} />
          <div>
            <span>{players[c].name}</span>
            {players[c].status && (
              <div className="acc-lbl" data-testid={`review-status-${c}`}>
                {players[c].status}
              </div>
            )}
          </div>
        </div>
        <div className={`acc rv-acc-pill ${c}`} aria-label={`Точность · ${SIDE_NAME[c]}`}>
          {s ? (
            <>
              {formatAccuracy(s.accuracy)}
              <small>%</small>
            </>
          ) : status === 'error' ? (
            <span className="none">—</span>
          ) : (
            <span className="skel" aria-label="считаем" />
          )}
        </div>
      </div>
    );
  };
  return (
    <section className="rv-duel" aria-label="Сравнение игроков">
      <div className="rv-duel-head">
        {col('w')}
        {col('b')}
      </div>
      {summary && (
        <div className="cats" aria-label="Ходы по категориям: белые — слева, чёрные — справа">
          {CATS.filter(({ cls }) => summary.w.classCounts[cls] > 0 || summary.b.classCounts[cls] > 0).map(({ cls, label }) => {
            const wCount = summary.w.classCounts[cls];
            const bCount = summary.b.classCounts[cls];
            const badge = MOVE_BADGE[cls];
            return (
              <div key={cls} data-testid={`cat-${cls}`} title={CLASS_TOOLTIP[cls]}>
                <span className={`cat-w${wCount ? '' : ' zero'}`} data-class={wCount ? cls : undefined}>
                  {wCount}
                </span>
                <span className="cl">
                  <RateMark rate={badge.rate} mark={badge.mark} cls={cls} />
                  {label}
                </span>
                <span className={`cat-b${bCount ? '' : ' zero'}`} data-class={bCount ? cls : undefined}>
                  {bCount}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** График, прогресс движка или ошибка разбора. */
function AnalysisBlock() {
  const status = useReviewStore((s) => s.status);
  const done = useReviewStore((s) => s.done);
  const total = useReviewStore((s) => s.total);
  const curve = useReviewStore((s) => s.curve);
  const ply = useReviewStore((s) => s.ply);
  const dots = useGraphDots();
  if (status === 'done') {
    return <EvalGraph curve={curve} dots={dots} cur={ply} onPick={(p) => useReviewStore.getState().setPly(p)} />;
  }
  if (status === 'error') {
    return (
      <div className="notice" role="alert">
        <AlertIcon />
        <div>
          <b>Не удалось разобрать партию</b>
          <p>
            {done > 0 ? `Движок остановился на ${done}-м полуходе. ` : ''}Ходы можно листать и без оценок.
          </p>
          <div className="row">
            <button type="button" className="btn" onClick={() => useReviewStore.getState().retry()}>
              <RetryIcon />
              Повторить разбор
            </button>
          </div>
        </div>
      </div>
    );
  }
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="rv-progress" role="status">
      <div className="t">
        <span>Разбираем партию…</span>
        <b>
          {done} из {total}
        </b>
      </div>
      <div className="bar" aria-hidden>
        <i style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** Кликабельные чипы ключевых моментов в разборе (CHE-102): Зевки, Промахи, Ошибки, Блестящие. */
const KEY_CHIPS: { cls: MoveClass; label: string }[] = [
  { cls: 'blunder', label: 'Зевки' },
  { cls: 'miss', label: 'Промахи' },
  { cls: 'mistake', label: 'Ошибки' },
  { cls: 'brilliant', label: 'Блестящие' },
];

function ReviewChips() {
  const analysis = useReviewStore((s) => s.analysis);
  const ply = useReviewStore((s) => s.ply);
  if (!analysis) return null;
  const items = KEY_CHIPS.map(({ cls, label }) => ({
    cls,
    label,
    plies: analysis.moves.filter((m) => m.classification === cls).map((m) => m.ply),
  })).filter((x) => x.plies.length > 0);
  if (items.length === 0) return null;
  const jump = (plies: number[]) => {
    const next = plies.find((p) => p > ply) ?? plies[0]!;
    useReviewStore.getState().setPly(next);
  };
  return (
    <div className="rv-chips" role="group" aria-label="Ключевые моменты" data-testid="review-chips">
      {items.map(({ cls, label, plies }) => {
        const badge = MOVE_BADGE[cls];
        return (
          <button key={cls} type="button" className="rv-chip" data-class={cls} onClick={() => jump(plies)}>
            <RateMark rate={badge.rate} mark={badge.mark} cls={cls} />
            <span>
              {label} <b>{plies.length}</b>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Список ходов в разборе со значками классов: активная строка липкая (sticky) и центрируется при навигации. */
function ReviewMoveList() {
  const game = useReviewStore((s) => s.game);
  const analysis = useReviewStore((s) => s.analysis);
  const ply = useReviewStore((s) => s.ply);
  const notation = useSettings((s) => s.notation);
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (ply <= 0) {
      el.scrollTop = 0;
      return;
    }
    const rowIndex = Math.floor((ply - 1) / 2);
    const row = el.children[rowIndex] as HTMLElement | undefined;
    if (!row) return;
    // Суммируем высоты предыдущих строк: не зависит от position: sticky у активной строки.
    let naturalTop = 0;
    for (let i = 0; i < rowIndex; i++) {
      naturalTop += (el.children[i] as HTMLElement | undefined)?.offsetHeight ?? 0;
    }
    el.scrollTop = Math.max(0, naturalTop - (el.clientHeight - row.offsetHeight) / 2);
  }, [ply]);

  if (!game || game.plies.length === 0) return null;
  const rows: [ReviewPly, ReviewPly | undefined][] = [];
  for (let i = 0; i < game.plies.length; i += 2) rows.push([game.plies[i]!, game.plies[i + 1]]);
  const cell = (p: ReviewPly | undefined) => {
    if (!p) return <span className="m" />;
    const a = analysisAt(analysis, p.ply);
    const badge = a ? MOVE_BADGE[a.classification] : null;
    const active = ply === p.ply;
    return (
      <button
        type="button"
        className={`m rv-mv${active ? ' cur' : ''}`}
        aria-current={active ? 'step' : undefined}
        onClick={() => useReviewStore.getState().setPly(p.ply)}
      >
        <span>{formatSan(p.san, notation)}</span>
        {badge && a && <RateMark rate={badge.rate} mark={badge.mark} cls={a.classification} />}
      </button>
    );
  };
  return (
    <ol ref={listRef} className="moves rv-moves" aria-label="Ходы в разборе" data-testid="review-moves">
      {rows.map(([w, b], i) => {
        const isCurrentRow = w.ply === ply || b?.ply === ply;
        return (
          <li key={i} className={isCurrentRow ? 'cur-row' : undefined}>
            <span className="n" aria-hidden>
              {i + 1}.
            </span>
            {cell(w)}
            {cell(b)}
          </li>
        );
      })}
    </ol>
  );
}

/** Форматирует цепочку эволюции дебюта: «C50 Итальянская партия → C55 Защита двух коней». */
function formatOpeningChain(chain: readonly OpeningInfo[]): string {
  if (chain.length === 0) return '';
  if (chain.length === 1) return `${chain[0]!.eco} ${chain[0]!.name}`;
  const shown = chain.length <= 3 ? chain : [chain[0]!, chain[chain.length - 1]!];
  return shown.map((o) => `${o.eco} ${o.name}`).join(' → ');
}

/** Текст перехода или первого определения дебюта в карточке хода. */
function openingStepText(step: OpeningStep | null): string | null {
  if (!step) return null;
  return step.prev ? `Переход: ${step.prev.name} → ${step.opening.name}` : `Дебют: ${step.opening.eco} ${step.opening.name}`;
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
  actions,
}: {
  players: Record<Color, ReviewPlayer>;
  /** Мой цвет; null — на одном экране или зритель. */
  me: Color | null;
  /** `false` — чужая партия: `me` только сторона, с которой на неё смотрят. */
  own?: boolean;
  /** «28 ходов · 5+0». */
  meta: string;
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

  const timeline = useMemo(
    () => (game ? openingTimeline(game.plies.map((p) => p.fenAfter)) : null),
    [game],
  );
  // В шапке всегда показываем итоговый дебют партии, чтобы название не прыгало при листании ходов.
  const shownChain = timeline?.chain ?? [];
  const openingText = formatOpeningChain(shownChain.length > 0 ? shownChain : opening ? [opening] : []);
  const openingStep = ply > 0 ? (timeline?.steps.get(ply) ?? null) : null;
  const momentIdx = moments.findIndex((m) => m.ply === ply);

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
            </div>
          ) : (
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
      {shareOpen && (
        <ShareModal
          players={players}
          meta={meta}
          text={game && shareText(game, own ? me : null, players[me === 'w' ? 'b' : 'w'].name)}
          onClose={() => {
            useReviewStore.getState().setShareOpen(false);
            shareRef.current?.focus();
          }}
        />
      )}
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
