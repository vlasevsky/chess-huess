'use client';

// Карточка «Ваш вариант» (CHE-255): стоит на месте карточки хода, пока игрок ходит сам.
import type { EndReason, MoveClass } from '@chess/contract';
import { MOVE_BADGE } from '@chess/chess-core';
import { useEffect, useMemo, useRef } from 'react';
import { squareToView } from '@/components/board/game/coords';
import { useBoardStore } from '@/components/board/game/boardStore';
import { formatSan } from '@/features/game/notation';
import { useSettings } from '@/features/settings/settingsStore';
import { formatEvalLabel } from './EvalBar';
import { RateMark } from './parts';
import { useVariation, variationClasses, variationEval } from './variation';

const END_TEXT: Partial<Record<EndReason, string>> = {
  checkmate: 'Мат',
  stalemate: 'Пат',
  insufficient_material: 'Ничья: мало фигур',
  threefold: 'Ничья: повторение',
  fifty_moves: 'Ничья: 50 ходов',
};

/** Идёт ли свой вариант. */
export const useVariationOn = (): boolean => useVariation((s) => s.base !== null);

function useClasses(): (MoveClass | null)[] {
  const base = useVariation((s) => s.base);
  const moves = useVariation((s) => s.moves);
  const evals = useVariation((s) => s.evals);
  return useMemo(() => variationClasses({ base, moves, evals }), [base, moves, evals]);
}

/** Значок класса; пока движок считает — индикатор, движок не ответил — прочерк. */
function MoveMark({ cls }: { cls: MoveClass | null }) {
  const failed = useVariation((s) => s.failed);
  if (cls) return <RateMark rate={MOVE_BADGE[cls].rate} mark={MOVE_BADGE[cls].mark} cls={cls} />;
  return (
    <span className="rv-var-wait" data-testid="variation-wait" aria-hidden>
      {failed ? '–' : <span className="spin" />}
    </span>
  );
}

/** Значок на клетке последнего хода варианта. Стрелок в варианте нет. */
export function VariationBoardMark() {
  const orientation = useBoardStore((s) => s.orientation);
  const step = useVariation((s) => s.step);
  const move = useVariation((s) => s.moves[s.step - 1]);
  const cls = useClasses()[step - 1] ?? null;
  if (!move) return null;
  const to = move.uci.slice(2, 4);
  const { col, row } = squareToView(to, orientation);
  return (
    <div className="rv-layer" data-testid="review-layer" data-square={to} data-rate={cls ? MOVE_BADGE[cls].rate : undefined}>
      <div className="rv-sq-badge" style={{ left: `${col * 12.5}%`, top: `${row * 12.5}%` }}>
        <MoveMark key={`${step}-${move.uci}`} cls={cls} />
      </div>
    </div>
  );
}

/** `phone` — ходы одной строкой вбок и число оценки: шкала там без подписи. */
export function VariationCard({ phone = false }: { phone?: boolean }) {
  const variation = useVariation();
  const classes = useClasses();
  const notation = useSettings((s) => s.notation);
  const hint = useBoardStore((s) => s.hint);
  const listRef = useRef<HTMLOListElement>(null);
  const { moves, step, failed } = variation;
  const current = moves[step - 1];
  const cls = classes[step - 1];
  const evaluation = variationEval(variation, step);
  const end = current?.end ? END_TEXT[current.end] : undefined;

  // Текущий ход варианта всегда на виду.
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const item = list.children[Math.max(0, step - 1)] as HTMLElement | undefined;
    if (!item) return;
    list.scrollLeft = step === 0 ? 0 : item.offsetLeft - (list.clientWidth - item.offsetWidth) / 2;
    list.scrollTop = item.offsetTop; // ряд целиком: половины строк не видны
  }, [step, moves]);

  return (
    <section className={`rv-cur rv-var${phone ? ' ph-card' : ''}`} data-testid="review-variation" aria-label="Ваш вариант">
      <div className="rv-var-head">
        {/* Почему хода не будет (CHE-282) — на месте заголовка. */}
        {hint ? (
          <p key={hint.id} className="l1 move-hint" role="status" data-testid="move-hint">
            {hint.text}
          </p>
        ) : (
          <p className="l1">Ваш вариант</p>
        )}
        {!hint && (end ?? (failed && !cls)) && <span className={`rv-var-note${end ? ' end' : ''}`}>{end ?? 'Не удалось оценить'}</span>}
        {phone && evaluation && (
          <span className="rv-var-eval" data-testid="review-eval">
            <span className="visually-hidden">Оценка позиции </span>
            {formatEvalLabel(evaluation)}
          </span>
        )}
      </div>
      <ol className="rv-var-moves" ref={listRef} aria-label="Ходы варианта">
        {moves.map((m, i) => {
          const c = classes[i];
          const san = formatSan(m.san, notation);
          return (
            <li key={i}>
              {(m.color === 'w' || i === 0) && <span className="no">{m.no}</span>}
              <button
                type="button"
                className={`rv-var-mv${i + 1 === step ? ' cur' : ''}${i + 1 > step ? ' ahead' : ''}`}
                aria-current={i + 1 === step ? 'step' : undefined}
                aria-label={`${san}, ${c ? MOVE_BADGE[c].label.toLowerCase() : failed ? 'без оценки' : 'считаем'}`}
                onClick={() => variation.goTo(i + 1)}
              >
                {san}
                <MoveMark cls={c ?? null} />
              </button>
            </li>
          );
        })}
      </ol>
      <p className="visually-hidden" aria-live="polite">
        {current ? [formatSan(current.san, notation), cls && MOVE_BADGE[cls].label, end].filter(Boolean).join('. ') : 'Начало варианта'}
      </p>
    </section>
  );
}
