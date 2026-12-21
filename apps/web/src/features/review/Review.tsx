'use client';

import { createGame, MOVE_BADGE, type MoveRate } from '@chess/chess-core';
import type { Color, MoveClass } from '@chess/contract';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { squareToView } from '@/components/board/game/coords';
import { useBoardStore } from '@/components/board/game/boardStore';
import { PanelBody, PanelFoot } from '@/components/layout/AppShell';
import { AlertIcon, FirstIcon, LastIcon, NextIcon, PrevIcon, RetryIcon, ShareIcon } from '@/components/ui/icons';
import { clickSquare, EMPTY_INPUT } from '@/features/online/moveInput';
import { analysisAt, CLASS_TOOLTIP, plyVerdict, reviewHeadline, verdictNote, type PlyVerdict, type ReviewPly } from './model';
import { EvalBar } from './EvalBar';
import { BestArrow, EvalGraph, formatAccuracy, RateMark, ReviewAvatar, SIDE_NAME, titleOf, useGraphDots, type ReviewPlayer } from './parts';
import { useReviewKeys } from './hooks';
import { judgeRetryMove, RETRY_MAX_ATTEMPTS, RETRY_TEXT, RETRYABLE_CLASSES, useReviewRetry } from './retry';
import { useReviewStore } from './reviewStore';
import { ShareModal } from './ShareModal';
import { formatSan } from '@/features/game/notation';
import { useSettings } from '@/features/settings/settingsStore';

/** Строка «Победа · соперник сдался · 28 ходов · 5+0». */
export function useHeadline(me: Color | null) {
  const game = useReviewStore((s) => s.game);
  return game ? reviewHeadline(game.result, game.endReason, me) : null;
}

/** Полуход с оценкой, если разбор до него дошёл. */
function useVerdict(ply: number): { p: ReviewPly | null; v: PlyVerdict | null } {
  const game = useReviewStore((s) => s.game);
  const analysis = useReviewStore((s) => s.analysis);
  return useMemo(() => {
    const p = game?.plies[ply - 1] ?? null;
    return { p, v: p ? plyVerdict(p, analysisAt(analysis, ply)) : null };
  }, [game, analysis, ply]);
}

/**
 * Слой разбора поверх доски (UX/UI §3.4): клетка «куда» цветом оценки, бейдж-кружок в её
 * правом верхнем углу и стрелка лучшего хода. «Откуда» — обычная подсветка последнего хода.
 * Без анимации, кроме появления бейджа (360 мс, прерывается следующим ходом).
 */
export function ReviewBoardLayer() {
  const open = useReviewStore((s) => s.open);
  const ply = useReviewStore((s) => s.ply);
  const orientation = useBoardStore((s) => s.orientation);
  const retryPly = useReviewRetry((s) => s.ply);
  const retryRevealed = useReviewRetry((s) => s.revealed);
  const { p, v } = useVerdict(ply);
  if (!open) return null;
  const hidingForRetry = retryPly === ply && !retryRevealed;
  if (!p || !v || hidingForRetry) return <EvalBar />;
  const to = squareToView(p.to, orientation);
  const rate = v.badge.rate;
  return (
    <>
      <EvalBar />
      {/* Клетка доски — тёплая подсветка как у последнего хода (CHE-84: цвета классов только на бейджах). */}
      <style>{`.board-box .cb-sq[data-square="${p.to}"]::before{background:var(--color-move-last)}`}</style>
      <div className="rv-layer" data-testid="review-layer" data-rate={rate} data-square={p.to}>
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
          <small>Нажмите, чтобы разобрать позицию и найти лучший ход</small>
        </div>
        <span className="rv-miss-arrow" aria-hidden>
          ›
        </span>
      </div>
    </button>
  );
}

/** Сравнение игроков: контрастные плашки точности, титул, 11 классов ходов. Белые слева, чёрные справа. */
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
        {s && <div className="title-chip">«{titleOf(s.title)}»</div>}
      </div>
    );
  };
  return (
    <section className="rv-duel" aria-label="Сравнение игроков">
      {col('w')}
      {col('b')}
      {summary && (
        <div className="cats" aria-label="Ходы по категориям: белые — слева, чёрные — справа">
          {CATS.map(({ cls, label }) => {
            const wCount = summary.w.classCounts[cls];
            const bCount = summary.b.classCounts[cls];
            const badge = MOVE_BADGE[cls];
            const rowZero = wCount === 0 && bCount === 0;
            return (
              <div key={cls} data-testid={`cat-${cls}`} className={rowZero ? 'cat-zero' : undefined} title={CLASS_TOOLTIP[cls]}>
                <span className={`cw${wCount ? '' : ' zero'}`} data-class={wCount ? cls : undefined}>
                  {wCount}
                </span>
                <span className="cl">
                  <RateMark rate={badge.rate} mark={badge.mark} cls={cls} />
                  {label}
                </span>
                <span className={`cb${bCount ? '' : ' zero'}`} data-class={bCount ? cls : undefined}>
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

/** Список ходов в разборе со значками классов, синхронизированный с доской и графиком (CHE-102). */
function ReviewMoveList() {
  const game = useReviewStore((s) => s.game);
  const analysis = useReviewStore((s) => s.analysis);
  const ply = useReviewStore((s) => s.ply);
  const notation = useSettings((s) => s.notation);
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
    <ol className="moves rv-moves" aria-label="Ходы в разборе" data-testid="review-moves">
      {rows.map(([w, b], i) => (
        <li key={i}>
          <span className="n" aria-hidden>
            {i + 1}.
          </span>
          {cell(w)}
          {cell(b)}
        </li>
      ))}
    </ol>
  );
}

/** Полоса режима «Ключевые моменты» над карточкой хода (CHE-134). */
function KeyMomentsBar() {
  const status = useReviewStore((s) => s.status);
  const moments = useReviewStore((s) => s.moments);
  const keyMode = useReviewStore((s) => s.keyMode);
  const ply = useReviewStore((s) => s.ply);
  if (status !== 'done') return null;
  if (moments.length === 0) {
    return (
      <p className="review-note" data-testid="key-moments-empty">
        Ровная партия без серьёзных ошибок
      </p>
    );
  }
  const store = useReviewStore.getState();
  if (!keyMode) {
    return (
      <button type="button" className="btn block" data-testid="key-moments-enter" onClick={() => store.enterKeyMoments()}>
        Ключевые моменты ({moments.length})
      </button>
    );
  }
  const idx = Math.max(0, moments.findIndex((m) => m.ply === ply));
  const isLast = idx >= moments.length - 1;
  return (
    <div className="offer rv-keybar" role="region" aria-label="Ключевые моменты" data-testid="key-moments-bar">
      <p>
        Ключевой момент {idx + 1} из {moments.length}
      </p>
      <div className="row">
        <button type="button" className="btn" disabled={idx <= 0} onClick={() => store.stepKeyMoment(-1)}>
          Назад
        </button>
        <button type="button" className="btn gold" onClick={() => (isLast ? store.exitKeyMoments() : store.stepKeyMoment(1))}>
          {isLast ? 'Смотреть всю партию' : 'Дальше'}
        </button>
      </div>
    </div>
  );
}

/** Текущий ход: значок, «22… Qb3 Зевок», ниже «→ Лучше: Na3». */
function CurrentMove() {
  const ply = useReviewStore((s) => s.ply);
  const game = useReviewStore((s) => s.game);
  const analysis = useReviewStore((s) => s.analysis);
  const status = useReviewStore((s) => s.status);
  const notation = useSettings((s) => s.notation);
  const retry = useReviewRetry();
  const { p, v } = useVerdict(ply);
  const moveAnalysis = analysisAt(analysis, ply);
  const inRetry = p !== null && retry.ply === p.ply;
  const canRetry = Boolean(p && v && v.arrow && v.bestSan && RETRYABLE_CLASSES.has(v.classification));

  // При переходе на другой ход — закрываем незавершённую попытку.
  useEffect(() => {
    const r = useReviewRetry.getState();
    if (r.ply !== null && r.ply !== ply) r.close();
  }, [ply]);

  // Пока идёт попытка (до раскрытия ответа): ставим доску на позицию до хода и принимаем клик игрока (CHE-135).
  useEffect(() => {
    if (!inRetry || !p || !game || !moveAnalysis || retry.revealed) return;
    const scene = useBoardStore.getState();
    scene.loadMoves(game.plies.slice(0, p.ply - 1).map((m) => [m.uci, m.san] as const));
    const onSq = (sq: string) => {
      const b = useBoardStore.getState();
      const res = clickSquare(createGame(p.fenBefore), p.color, b.input, sq);
      b.setInput(res.input);
      if (res.kind === 'move' || res.kind === 'promote') {
        const uci = res.kind === 'move' ? res.uci : `${res.from}${res.to}q`;
        const verdict = judgeRetryMove(uci, moveAnalysis.bestMove, p.color, moveAnalysis.evalBefore);
        useReviewRetry.getState().submit(verdict);
      }
    };
    scene.setOnSquare(onSq);
    return () => {
      const b = useBoardStore.getState();
      b.setOnSquare(null);
      b.setInput(EMPTY_INPUT);
      b.loadMoves(game.plies.slice(0, p.ply).map((m) => [m.uci, m.san] as const));
    };
  }, [inRetry, p, game, moveAnalysis, retry.revealed]);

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
      </div>
    );
  } else {
    rate = v.badge.rate;
    body = (
      <>
        <div className="rv-cur-top">
          <RateMark rate={v.badge.rate} mark={v.badge.mark} cls={v.classification} />
          <div className="rv-cur-text">
            <div className="l1">
              <span className="no">{p.no}</span>
              {formatSan(p.san, notation)}
              <span className="word">{v.badge.label}</span>
            </div>
            <div className="l2">
              {inRetry && !retry.revealed ? (
                <span>
                  {retry.verdict ? RETRY_TEXT[retry.verdict] : `Сделайте лучший ход (попытка ${retry.attempts + 1} из ${RETRY_MAX_ATTEMPTS})`}
                </span>
              ) : v.arrow && v.bestSan ? (
                <>
                  <span className="arr" aria-hidden />
                  Лучше было <b>{formatSan(v.bestSan, notation)}</b>
                </>
              ) : (
                verdictNote(v)
              )}
            </div>
          </div>
        </div>
        {canRetry && (
          <div className="row rv-cur-act">
            {!inRetry ? (
              <button type="button" className="btn" data-testid="retry-start" onClick={() => useReviewRetry.getState().start(p.ply)}>
                Найти лучший ход
              </button>
            ) : !retry.revealed ? (
              <button type="button" className="btn ghost" data-testid="retry-reveal" onClick={() => useReviewRetry.getState().reveal()}>
                Показать ответ
              </button>
            ) : (
              <button type="button" className="btn" data-testid="retry-done" onClick={() => useReviewRetry.getState().close()}>
                {retry.verdict === 'correct' ? 'Верно! Продолжить' : 'Продолжить'}
              </button>
            )}
          </div>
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
  meta,
  actions,
}: {
  players: Record<Color, ReviewPlayer>;
  /** Мой цвет; null — на одном экране или зритель. */
  me: Color | null;
  /** «28 ходов · 5+0». */
  meta: string;
  /** Под «Поделиться»: ряд «Реванш / Новая партия» или состояние реванша онлайн. */
  actions: ReactNode;
}) {
  useReviewKeys();
  const status = useReviewStore((s) => s.status);
  const opening = useReviewStore((s) => s.analysis?.opening);
  const shareOpen = useReviewStore((s) => s.shareOpen);
  const tab = useReviewStore((s) => s.tab);
  const headline = useHeadline(me);
  const shareRef = useRef<HTMLButtonElement>(null);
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
          {opening && (
            <p className="rv-sub" data-testid="review-opening">
              {opening.eco} {opening.name}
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
            <KeyMomentsBar />
            <CurrentMove />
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
              onClick={() => useReviewStore.getState().enterKeyMoments()}
            >
              Начать разбор
            </button>
          ) : null}
          <button
            ref={shareRef}
            type="button"
            className={`btn${tab === 'moves' ? ' primary' : ''} block`}
            disabled={status !== 'done'}
            onClick={() => useReviewStore.getState().setShareOpen(true)}
          >
            <ShareIcon />
            Поделиться карточкой
          </button>
          {actions}
        </div>
      </PanelFoot>
      {shareOpen && (
        <ShareModal
          players={players}
          meta={meta}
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
