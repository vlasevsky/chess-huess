'use client';

import { useEffect, useRef } from 'react';
import { useBoardStore, type BoardMove } from '@/components/board/game/boardStore';
import { FlipIcon, NextIcon, PrevIcon, RetryIcon, UndoIcon } from '@/components/ui/icons';
import { formatSan } from '@/features/game/notation';
import { EMPTY_INPUT } from '@/features/online/moveInput';
import { useSettings } from '@/features/settings/settingsStore';
import { freeBoardStatus, onFreeSquare, useFreeBoard } from './freeBoardStore';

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

/** Панель под доской: до первого хода подсказка, потом очередь хода, история и кнопки. */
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
        </>
      )}
    </div>
  );
}

/** История одной строкой: текущий ход выделен и всегда виден, отменённое продолжение бледнее. */
function FreeMoves({ moves, ply }: { moves: readonly BoardMove[]; ply: number }) {
  const ref = useRef<HTMLOListElement>(null);
  const notation = useSettings((s) => s.notation);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const cur = el.querySelector('[aria-current]');
    if (!cur) {
      el.scrollLeft = 0;
      return;
    }
    // Текущий ход у правого края с запасом на следующий: видно, как к нему пришли.
    el.scrollLeft += cur.getBoundingClientRect().right - el.getBoundingClientRect().right + 40;
  }, [moves, ply]);

  return (
    <ol className="free-moves" ref={ref} aria-label="История ходов">
      {moves.map(([, san], i) => (
        <li key={i} className={i >= ply ? 'ahead' : undefined} aria-current={i === ply - 1 ? 'step' : undefined}>
          {i % 2 === 0 && <span className="n">{i / 2 + 1}.</span>}
          {formatSan(san, notation)}
        </li>
      ))}
      {moves.length === 0 && <li className="ahead">Ходов пока нет</li>}
    </ol>
  );
}
