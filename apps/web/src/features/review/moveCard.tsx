'use client';

// Что написано в карточке хода (CHE-253): одно содержание для широкого экрана и телефона.
import { MOVE_BADGE, type OpeningStep } from '@chess/chess-core';
import type { Color, MoveClass, SAN, UCI } from '@chess/contract';
import { useMemo, type ReactNode } from 'react';
import { useBoardStore } from '@/components/board/game/boardStore';
import { classColor } from '@/components/game/moveClass';
import { formatSan } from '@/features/game/notation';
import { useSettings } from '@/features/settings/settingsStore';
import { openingStepText, useVerdict } from './blocks';
import { atEnd, nextOwnError, stepsAt, type ReviewContext, type ReviewStep } from './cursor';
import { analysisAt, betterLineOf, betterNoteOf, verdictNote, type PlyVerdict } from './model';
import type { ReviewPlayer } from './parts';
import { RETRY_MAX_ATTEMPTS, RETRY_TEXT, useReviewRetry } from './retry';
import { useReviewStore } from './reviewStore';

const STEP_NAME: Record<ReviewStep, string> = {
  before: 'До ошибки',
  played: 'Ваш ход',
  punish: 'Чем накажут',
  better: 'Как надо было',
};

/** Партия, оценки и кто смотрит: из них считаются шаги и свои ошибки. */
function useReviewContext(): ReviewContext {
  const game = useReviewStore((s) => s.game);
  const analysis = useReviewStore((s) => s.analysis);
  const viewer = useReviewStore((s) => s.viewer);
  return useMemo(() => ({ game, analysis, viewer }), [game, analysis, viewer]);
}

/** «Дальше» и «К моей ошибке (1/3)»: что нажимается на этом месте. */
export function useReviewNav() {
  const ctx = useReviewContext();
  const cursor = useReviewStore((s) => s.cursor);
  return useMemo(() => ({ atEnd: atEnd(ctx, cursor), ownError: nextOwnError(ctx, cursor) }), [ctx, cursor]);
}

/** Шаги хода, на котором стоит разбор, и стрелки этого шага. */
export function useReviewStep() {
  const ctx = useReviewContext();
  const { ply, step } = useReviewStore((s) => s.cursor);
  const revealed = useReviewRetry((s) => s.ply === ply && s.revealed);
  const verdict = useVerdict(ply);
  const steps = useMemo(() => stepsAt(ctx, ply), [ctx, ply]);
  const single = steps.length === 1;
  return {
    ...verdict,
    ply,
    step,
    steps,
    single,
    /** Стоит ли на доске сам ход: тогда на нём значок оценки. */
    moveShown: step === 'played' || step === 'punish',
    /** На доске не больше одной стрелки: у хода одним экраном — ответ, лучший ход там только текстом. */
    showReply: single || step === 'punish',
    showBest: step === 'better' || (step === 'before' && revealed),
  };
}

export interface CardAction {
  label: string;
  /** Начало линии в скобках — на широком экране. */
  hint?: string;
  testId: string;
  /** Кнопка шага подписана и на телефоне; у обычного хода там хватает иконки. */
  primary: boolean;
  run: () => void;
}

export interface MoveCardView {
  verdict: PlyVerdict | null;
  /** Строка над заголовком: чей ход или шаг своей ошибки. */
  over: ReactNode;
  title: ReactNode;
  /** Заголовок — фраза, а не ход: может занять две строки. */
  phrase: boolean;
  why: string | null;
  better: SAN | null;
  note: ReactNode;
  opening: string | null;
  action: CardAction | null;
}

const Word = ({ cls }: { cls: MoveClass }) => (
  <span className="word" data-class={cls} style={classColor(cls)}>
    {MOVE_BADGE[cls].label}
  </span>
);

/** Карточка хода. Почему ход на доске не принят (CHE-282) — на месте верхней строки, её нет — на месте пояснения. */
export function useMoveCard(players: Record<Color, ReviewPlayer>, openingStep: OpeningStep | null, startHint: string): MoveCardView {
  const card = useCard(players, openingStep, startHint);
  const hint = useBoardStore((s) => s.hint);
  if (!hint) return card;
  const text = (
    <span key={hint.id} className="move-hint" data-testid="move-hint">
      {hint.text}
    </span>
  );
  return card.over ? { ...card, over: text } : { ...card, note: text };
}

function useCard(players: Record<Color, ReviewPlayer>, openingStep: OpeningStep | null, startHint: string): MoveCardView {
  const { p, v, punishment, ply, step, steps, single } = useReviewStep();
  const status = useReviewStore((s) => s.status);
  const analysis = useReviewStore((s) => s.analysis);
  const viewer = useReviewStore((s) => s.viewer);
  const notation = useSettings((s) => s.notation);
  const retry = useReviewRetry();
  const san = (text: SAN) => formatSan(text, notation);
  const view: MoveCardView = { verdict: null, over: null, title: 'Начальная позиция', phrase: false, why: null, better: null, note: null, opening: null, action: null };
  if (!p) return { ...view, note: startHint };

  const showLine = (moves: { uci: UCI; san: SAN }[], primary: boolean): CardAction | null =>
    moves.length === 0
      ? null
      : {
          label: 'Показать продолжение',
          hint: `(${moves.slice(0, 3).map((m) => san(m.san)).join(' ')})`,
          testId: 'review-show-line',
          primary,
          run: () => useReviewStore.getState().startPreviewLine(moves),
        };

  if (single || !v) {
    const opening = openingStepText(openingStep);
    const book = v?.classification === 'book' && !v.arrow && opening !== null;
    const betterNote = v ? betterNoteOf(p, analysisAt(analysis, ply)) : null;
    return {
      ...view,
      verdict: v,
      over: p.color === viewer ? 'Ваш ход' : players[p.color].name,
      title: (
        <>
          <span className="no">{p.no}</span>
          {san(p.san)}
          {v && <Word cls={v.classification} />}
        </>
      ),
      why: punishment?.reason ?? betterNote,
      better: v?.arrow && v.bestSan ? san(v.bestSan) : null,
      note: !v
        ? status === 'error'
          ? 'Оценки нет: разбор не удался.'
          : 'Оценка появится, когда движок дойдёт до хода.'
        : v.arrow || punishment || betterNote || book
          ? null
          : verdictNote(v),
      opening,
      action: punishment && showLine(punishment.line, false),
    };
  }

  const over = (
    <>
      {STEP_NAME[step]} <span className="rv-step-no">· {steps.indexOf(step) + 1} из {steps.length}</span>
    </>
  );
  const best = v.bestSan && (
    <>
      Лучше было <b>{san(v.bestSan)}</b>
    </>
  );
  switch (step) {
    case 'before': {
      if (retry.ply !== ply) {
        const run = () => useReviewRetry.getState().start(ply);
        return { ...view, over, title: 'Ваш ход. Что бы вы сыграли?', phrase: true, action: { label: 'Найти лучший ход', testId: 'retry-start', primary: true, run } };
      }
      if (retry.revealed) {
        return { ...view, over, title: retry.verdict === 'correct' ? RETRY_TEXT.correct : best, phrase: true, better: retry.verdict === 'correct' ? san(v.bestSan!) : null };
      }
      return {
        ...view,
        over,
        phrase: true,
        title: retry.tried
          ? `Проверяем ${san(retry.tried.san)}…`
          : retry.failed
            ? 'Не удалось проверить'
            : retry.verdict
              ? RETRY_TEXT[retry.verdict]
              : 'Сделайте ход на доске',
        note: retry.failed ? 'Сделайте ход ещё раз' : `Попытка ${Math.min(retry.attempts + 1, RETRY_MAX_ATTEMPTS)} из ${RETRY_MAX_ATTEMPTS}`,
        action: { label: 'Показать ответ', testId: 'retry-reveal', primary: true, run: () => useReviewRetry.getState().reveal() },
      };
    }
    case 'played':
      return {
        ...view,
        verdict: v,
        over,
        phrase: true,
        title: (
          <>
            Вы сыграли {san(p.san)}. <Word cls={v.classification} />
          </>
        ),
      };
    case 'punish':
      return { ...view, verdict: v, over, phrase: true, title: <span className="rv-title-why">{punishment?.reason}</span> };
    case 'better': {
      const a = analysisAt(analysis, ply);
      return { ...view, over, phrase: true, title: best, note: betterNoteOf(p, a), action: showLine(betterLineOf(p, a), true) };
    }
  }
}
