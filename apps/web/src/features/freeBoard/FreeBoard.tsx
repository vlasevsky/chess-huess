'use client';

import { useDeferredValue, useEffect, useMemo, useRef } from 'react';
import { useBoardStore, type BoardMove } from '@/components/board/game/boardStore';
import { FlipIcon, NextIcon, PrevIcon, RetryIcon, UndoIcon } from '@/components/ui/icons';
import { formatSan } from '@/features/game/notation';
import { EMPTY_INPUT } from '@/features/online/moveInput';
import { useSettings } from '@/features/settings/settingsStore';
import { freeBoardStatus, freeOpenings, onFreeSquare, useFreeBoard } from './freeBoardStore';

/**
 * Подключает свободную доску к экрану: стартовая позиция при входе, ввод и уборка при уходе. Возвращает сторону внизу, если её закрепил игрок.
 */
export function useFreeBoardScene(interactive: boolean) {
  useEffect(() => {
    useFreeBoard.getState().open();
    return () => useFreeBoard.getState().close();
  }, []);

  useEffect(() => {
    const board = useBoardStore.getState();
    board.setOnSquare(interactive ? onFreeSquare : null);
    if (interactive) return;
    board.setInput(EMPTY_INPUT);
    if (board.promotion) board.answerPromotion(null);
  }, [interactive]);

  return useFreeBoard((s) => s.orientation);
}

/** Панель под доской: до первого хода подсказка, потом очередь хода, история, кнопки и строка дебюта. */
export function FreeBoardBar() {
  const moves = useFreeBoard((s) => s.moves);
  const ply = useFreeBoard((s) => s.ply);
  const touched = useFreeBoard((s) => s.touched);
  const hint = useBoardStore((s) => s.hint);
  const cleared = useFreeBoard((s) => s.cleared !== null);
  const { back, forward, clear, restore, flip } = useFreeBoard.getState();

  return (
    <div className={`free-bar${touched ? '' : ` free-hint${hint ? ' refused' : ''}`}`} role="group" aria-label="Свободная доска" data-testid="free-board">
      <div className="free-info">
        <p className="free-status" role="status">
          {hint ? <span key={hint.id} className="move-hint">{hint.text}</span> : touched ? freeBoardStatus({ moves, ply }) : 'Пробуйте ходы за обе стороны'}
        </p>
        {/* Подсказке нужны обе строки: в узкой панели она длиннее одной. */}
        {touched && !hint && <FreeMoves moves={moves} ply={ply} />}
      </div>
      {touched && (
        <>
          <button type="button" className="btn icon" aria-label="Назад" title="Назад на ход" disabled={ply === 0} onClick={back}>
            <PrevIcon />
          </button>
          <button type="button" className="btn icon" aria-label="Вперёд" title="Вперёд на ход" disabled={ply === moves.length} onClick={forward}>
            <NextIcon />
          </button>
          <button type="button" className="btn icon" aria-label="Перевернуть доску" title="Перевернуть доску" onClick={flip}>
            <FlipIcon />
          </button>
          <button
            type="button"
            className="btn free-reset"
            title={cleared ? 'Вернуть позицию' : 'Собрать фигуры'}
            disabled={!cleared && moves.length === 0}
            onClick={cleared ? restore : clear}
          >
            {cleared ? <UndoIcon size={18} /> : <RetryIcon />}
            <span>{cleared ? 'Вернуть позицию' : 'Собрать фигуры'}</span>
          </button>
          <FreeOpeningLine moves={moves} ply={ply} />
        </>
      )}
    </div>
  );
}

/**
 * Название дебюта текущей позиции (CHE-264). Строка есть всегда: кнопки над ней не прыгают, когда название появляется.
 * Первое обращение к базе строит книгу (~0,1 с), поэтому название рисуется после хода, а не вместе с ним.
 */
function FreeOpeningLine({ moves, ply }: { moves: readonly BoardMove[]; ply: number }) {
  const line = useDeferredValue(moves);
  const at = useDeferredValue(ply);
  const openings = useMemo(() => freeOpenings(line), [line]);
  const opening = at > 0 ? openings[at - 1] : undefined;
  const text = !opening
    ? 'Начальная позиция'
    : !opening.name
      ? 'Дебюта нет в базе'
      : opening.known
        ? opening.name
        : `Последний известный дебют: ${opening.name}`;

  return (
    <p className={`free-opening${opening?.known ? ' known' : ''}`} aria-live="polite" title={text} data-testid="free-opening">
      {text}
    </p>
  );
}

/** История одной строкой: любой ход можно выбрать и продолжить иначе. Текущий выделен и всегда виден, отменённое продолжение бледнее. */
function FreeMoves({ moves, ply }: { moves: readonly BoardMove[]; ply: number }) {
  const ref = useRef<HTMLOListElement>(null);
  const notation = useSettings((s) => s.notation);
  const goTo = useFreeBoard((s) => s.goTo);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const cur = el.querySelector('[aria-current]');
    if (!cur) {
      el.scrollLeft = 0;
      return;
    }
    // Текущий ход виден вместе с соседними. Если он и так на виду, строка стоит: ход не уезжает из-под пальца.
    const box = el.getBoundingClientRect();
    const { left, right } = cur.getBoundingClientRect();
    if (right + 40 > box.right) el.scrollLeft += right + 40 - box.right;
    else if (left - 40 < box.left) el.scrollLeft += left - 40 - box.left;
  }, [moves, ply]);

  return (
    <ol className="free-moves" ref={ref} aria-label="История ходов">
      {moves.map(([, san], i) => {
        const text = formatSan(san, notation);
        return (
          <li key={i}>
            {i % 2 === 0 && <span className="n">{i / 2 + 1}.</span>}
            <button
              type="button"
              className={i >= ply ? 'ahead' : undefined}
              aria-current={i === ply - 1 ? 'step' : undefined}
              aria-label={`Ход ${Math.floor(i / 2) + 1} ${i % 2 === 0 ? 'белых' : 'чёрных'}: ${text}`}
              onClick={() => goTo(i + 1)}
            >
              {text}
            </button>
          </li>
        );
      })}
      {moves.length === 0 && <li className="none">Ходов пока нет</li>}
    </ol>
  );
}
