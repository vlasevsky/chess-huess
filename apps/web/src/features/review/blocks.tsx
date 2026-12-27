'use client';

// Блоки панели разбора, общие для широкого экрана (Review.tsx) и телефона (PhoneReview.tsx).
import { MOVE_BADGE, type OpeningStep } from '@chess/chess-core';
import type { Color, MoveClass, OpeningInfo } from '@chess/contract';
import { useEffect, useMemo, useRef } from 'react';
import { classColor } from '@/components/game/moveClass';
import { AlertIcon, RetryIcon } from '@/components/ui/icons';
import { StateArt } from '@/components/ui/StateArt';
import { useWaitStage } from '@/components/ui/WaitNote';
import { formatSan } from '@/features/game/notation';
import { useSettings } from '@/features/settings/settingsStore';
import { reviewErrors } from './cursor';
import { analysisAt, classTooltip, plyVerdict, punishmentOf, replyAnalysisAfter, type PlyVerdict, type PunishmentInfo, type ReviewPly } from './model';
import { EvalGraph, formatAccuracy, RateMark, ReviewAvatar, SIDE_NAME, useGraphDots, type ReviewPlayer } from './parts';
import { useReviewStore } from './reviewStore';
import { noAccuracyReason } from './accuracy';

/** Полуход с оценкой и объяснением наказания (если это ошибка). */
export function useVerdict(ply: number): { p: ReviewPly | null; v: PlyVerdict | null; punishment: PunishmentInfo | null } {
  const game = useReviewStore((s) => s.game);
  const analysis = useReviewStore((s) => s.analysis);
  const viewer = useReviewStore((s) => s.viewer);
  const notation = useSettings((s) => s.notation);
  return useMemo(() => {
    const p = game?.plies[ply - 1] ?? null;
    const a = analysisAt(analysis, ply);
    const nextA = replyAnalysisAfter(analysis, ply);
    const v = p ? plyVerdict(p, a) : null;
    const punishment = p ? punishmentOf(p, a, nextA, (san) => formatSan(san, notation), viewer !== null && p.color !== viewer) : null;
    return { p, v, punishment };
  }, [game, analysis, viewer, ply, notation]);
}

/** Сводка всех 11 классов ходов в разборе (CHE-97): белые слева, чёрные справа. */
const CATS: readonly MoveClass[] = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'miss', 'mistake', 'blunder', 'forced'];

/** Карточка главного упущенного хода (вкладка «Сводка»): клик открывает ход в пошаговом разборе. */
export function MissedMoveCard({ me }: { me: Color | null }) {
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

/** Сравнение игроков: контрастные плашки точности и 11 классов ходов (без титулов, они — на карточке «Поделиться»). */
export function Duel({ players }: { players: Record<Color, ReviewPlayer> }) {
  const status = useReviewStore((s) => s.status);
  const summary = useReviewStore((s) => s.summary);
  const col = (c: Color) => {
    const s = summary?.[c];
    const reason = s && noAccuracyReason(s);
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
          {s && s.accuracy !== null ? (
            <>
              {formatAccuracy(s.accuracy)}
              <small>%</small>
            </>
          ) : s || status === 'error' ? (
            <span className="none">—</span>
          ) : (
            <span className="skel" aria-label="считаем" />
          )}
        </div>
        {reason && <div className="acc-lbl">{reason}</div>}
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
          {CATS.filter((cls) => summary.w.classCounts[cls] > 0 || summary.b.classCounts[cls] > 0).map((cls) => {
            const wCount = summary.w.classCounts[cls];
            const bCount = summary.b.classCounts[cls];
            const badge = MOVE_BADGE[cls];
            return (
              <div key={cls} style={classColor(cls)} data-testid={`cat-${cls}`} title={classTooltip(cls)}>
                <span className={`cat-w${wCount ? '' : ' zero'}`} data-class={wCount ? cls : undefined}>
                  {wCount}
                </span>
                <span className="cl">
                  <RateMark rate={badge.rate} mark={badge.mark} cls={cls} />
                  {badge.plural}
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

/** График, прогресс движка или ошибка разбора. Вслух — только смена состояния, а не каждый полуход. */
export function AnalysisBlock() {
  const status = useReviewStore((s) => s.status);
  const starting = useReviewStore((s) => s.status === 'loading' && s.done === 0);
  return (
    <>
      <p className="visually-hidden" role="status">
        {status === 'done' ? 'Разбор готов' : status === 'loading' ? (starting ? 'Запускаем движок' : 'Разбираем партию') : ''}
      </p>
      {status === 'done' ? <Graph /> : status === 'error' ? <AnalysisFailed /> : <Progress starting={starting} />}
    </>
  );
}

function Graph() {
  const curve = useReviewStore((s) => s.curve);
  const game = useReviewStore((s) => s.game);
  const analysis = useReviewStore((s) => s.analysis);
  const ply = useReviewStore((s) => s.cursor.ply);
  const notation = useSettings((s) => s.notation);
  const dots = useGraphDots();
  const p = ply > 0 ? game?.plies[ply - 1] : null;
  const moveLabel = p ? `${p.no} ${formatSan(p.san, notation)}` : 'Начальная позиция';
  const currentEval = ply === 0 ? (analysisAt(analysis, 1)?.evalBefore ?? { type: 'cp' as const, value: 0 }) : (analysisAt(analysis, ply)?.evalAfter ?? null);
  return (
    <EvalGraph
      curve={curve}
      dots={dots}
      cur={ply}
      currentMoveLabel={moveLabel}
      currentEval={currentEval}
      onPick={(nextPly) => useReviewStore.getState().setPly(nextPly)}
    />
  );
}

function AnalysisFailed() {
  const done = useReviewStore((s) => s.done);
  return (
    <div className="notice" role="alert">
      <AlertIcon />
      <div>
        <b>Не удалось разобрать партию</b>
        <p>
          {done > 0 ? `Движок остановился на ${done}-м полуходе. ` : 'Движок не загрузился. '}Ходы можно листать и без оценок.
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

/** Пока движок грузится, считать нечего: полоса бежит, а не показывает 0% (CHE-266). */
function Progress({ starting }: { starting: boolean }) {
  const done = useReviewStore((s) => s.done);
  const total = useReviewStore((s) => s.total);
  const slow = useWaitStage(starting) === 'slow';
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="rv-progress" data-testid="review-progress">
      <div className="t">
        <span>{starting ? 'Запускаем движок…' : 'Разбираем партию…'}</span>
        {!starting && (
          <b>
            {done} из {total}
          </b>
        )}
      </div>
      <div className={`bar${starting ? ' starting' : ''}`} aria-hidden>
        <i style={starting ? undefined : { width: `${pct}%` }} />
      </div>
      {slow && <small>Связь медленная, движок ещё загружается. Ходы уже можно листать.</small>}
    </div>
  );
}

/** Кликабельные чипы ключевых моментов в разборе (CHE-102): Зевки, Промахи, Ошибки, Блестящие. */
const KEY_CHIPS: readonly MoveClass[] = ['blunder', 'miss', 'mistake', 'brilliant'];

export function ReviewChips() {
  const analysis = useReviewStore((s) => s.analysis);
  const ply = useReviewStore((s) => s.cursor.ply);
  if (!analysis) return null;
  const items = KEY_CHIPS.map((cls) => ({
    cls,
    plies: analysis.moves.filter((m) => m.classification === cls).map((m) => m.ply),
  })).filter((x) => x.plies.length > 0);
  if (items.length === 0) return null;
  const jump = (plies: number[]) => {
    const next = plies.find((p) => p > ply) ?? plies[0]!;
    useReviewStore.getState().setPly(next);
  };
  return (
    <div className="rv-chips" role="group" aria-label="Ключевые моменты" data-testid="review-chips">
      {items.map(({ cls, plies }) => {
        const badge = MOVE_BADGE[cls];
        return (
          <button key={cls} type="button" className="rv-chip" data-class={cls} onClick={() => jump(plies)}>
            <RateMark rate={badge.rate} mark={badge.mark} cls={cls} />
            <span>
              {badge.plural} <b>{plies.length}</b>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Список ходов в разборе со значками классов: активная строка липкая (sticky) и центрируется при навигации. */
export function ReviewMoveList() {
  const game = useReviewStore((s) => s.game);
  const analysis = useReviewStore((s) => s.analysis);
  const ply = useReviewStore((s) => s.cursor.ply);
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
export function formatOpeningChain(chain: readonly OpeningInfo[]): string {
  if (chain.length === 0) return '';
  if (chain.length === 1) return `${chain[0]!.eco} ${chain[0]!.name}`;
  const shown = chain.length <= 3 ? chain : [chain[0]!, chain[chain.length - 1]!];
  return shown.map((o) => `${o.eco} ${o.name}`).join(' → ');
}

/** Текст перехода или первого определения дебюта в карточке хода. */
export function openingStepText(step: OpeningStep | null): string | null {
  if (!step) return null;
  return step.prev ? `Переход: ${step.prev.name} → ${step.opening.name}` : `Дебют: ${step.opening.eco} ${step.opening.name}`;
}

/** Явное завершение линейного разбора на последнем шаге (CHE-292). */
export function ReviewCompleteCard({ phone = false }: { phone?: boolean }) {
  const game = useReviewStore((s) => s.game);
  const analysis = useReviewStore((s) => s.analysis);
  const viewer = useReviewStore((s) => s.viewer);
  const visitedErrors = useReviewStore((s) => s.visitedErrors);
  const errors = useMemo(() => reviewErrors({ game, analysis, viewer }), [game, analysis, viewer]);
  const visitedCount = useMemo(() => errors.filter((p) => visitedErrors.includes(p)).length, [errors, visitedErrors]);
  const store = useReviewStore.getState();

  return (
    <section className={phone ? 'rv-complete rv-complete-phone rv-finished' : 'rv-complete rv-finished'} aria-label="Разбор завершён" data-testid="review-complete">
      <div className="rv-complete-head">
        <StateArt name="review" />
        <div>
          <h2 className="rv-complete-title">Разбор завершён</h2>
          <p className="rv-complete-meta" data-testid="review-complete-count">
            {errors.length > 0
              ? `Просмотрено ошибок: ${visitedCount} из ${errors.length}`
              : viewer
                ? 'Ваших ошибок в партии нет'
                : 'Ошибок в партии нет'}
          </p>
        </div>
      </div>
      <div className="rv-complete-acts">
        {errors.length > 0 && (
          <button type="button" className="btn primary" data-testid="review-to-errors" onClick={() => store.toFirstError()}>
            К ошибкам
          </button>
        )}
        <button type="button" className={`btn${errors.length === 0 ? ' primary' : ''}`} data-testid="review-back-to-game" onClick={() => store.setTab('summary')}>
          Вернуться к партии
        </button>
        <button type="button" className="btn" data-testid="review-restart" onClick={() => store.startReview()}>
          С начала
        </button>
      </div>
    </section>
  );
}

