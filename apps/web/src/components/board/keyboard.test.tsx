import { createGame } from '@chess/chess-core';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clickSquare, EMPTY_INPUT } from '@/features/online/moveInput';
import { useReviewKeys } from '@/features/review/hooks';
import { setReviewAnalyzer, useReviewStore } from '@/features/review/reviewStore';
import { scholarGame } from '@/features/review/testing';
import { ChessBoard } from './ChessBoard';
import { useBoardStore } from './game/boardStore';

beforeEach(() => {
  useBoardStore.getState().reset();
  useBoardStore.getState().setOrientation('w');
  useReviewStore.getState().reset();
  setReviewAnalyzer(() => new Promise(() => {}));
});
afterEach(() => {
  setReviewAnalyzer(null);
  cleanup();
});

const sq = (name: string) => document.querySelector<HTMLButtonElement>(`[data-square="${name}"]`)!;

describe('управление доской с клавиатуры (CHE-285)', () => {
  it('одна остановка Tab на доске; стрелки двигают фокус относительно ориентации и упираются в края', () => {
    const onSquare = vi.fn();
    useBoardStore.getState().setOnSquare(onSquare);
    render(<ChessBoard />);

    const tabbable = [...document.querySelectorAll<HTMLButtonElement>('.cb-sq')].filter((el) => el.tabIndex === 0);
    expect(tabbable).toHaveLength(1);
    expect(tabbable[0]!.dataset.square).toBe('e2');

    sq('e2').focus();
    fireEvent.keyDown(sq('e2'), { key: 'ArrowUp' });
    expect(document.activeElement).toBe(sq('e3'));
    fireEvent.keyDown(sq('e3'), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(sq('f3'));
    fireEvent.keyDown(sq('f3'), { key: 'Home' });
    expect(document.activeElement).toBe(sq('a3'));
    // Край доски: стрелка влево не уводит фокус с a3.
    fireEvent.keyDown(sq('a3'), { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(sq('a3'));

    // Поворот доски (чёрные внизу): ArrowUp ведёт на ряд ниже по шахматной нумерации (a3 → a2).
    act(() => useBoardStore.getState().setOrientation('b'));
    fireEvent.keyDown(sq('a3'), { key: 'ArrowUp' });
    expect(document.activeElement).toBe(sq('a2'));
    fireEvent.keyDown(sq('a2'), { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(sq('b2'));
  });

  it('ход, рокировка, превращение и снятие выбора по Escape без мыши + озвучивание в live region', async () => {
    // Позиция с рокировкой и пешкой на a7 для превращения.
    const rules = createGame('4k3/P7/8/8/8/8/8/R3K2R w KQ - 0 1');
    const board = useBoardStore.getState();
    board.loadFen(rules.fen());
    board.setOnSquare((target) => {
      const res = clickSquare(rules, rules.turn(), useBoardStore.getState().input, target);
      useBoardStore.getState().setInput(res.input);
      if (res.kind === 'move') {
        const m = rules.move(res.uci)!;
        useBoardStore.getState().playMove([m.uci, m.san]);
      } else if (res.kind === 'promote') {
        void useBoardStore
          .getState()
          .askPromotion({ from: res.from, to: res.to, color: 'w' })
          .then((piece) => {
            if (!piece) return;
            const m = rules.move(`${res.from}${res.to}${piece}`)!;
            useBoardStore.getState().playMove([m.uci, m.san]);
          });
      }
    });

    render(<ChessBoard />);
    // Сохранены русские aria-label из CHE-79.
    expect(sq('e1')).toHaveAccessibleName('e1, белый король');

    // Выбор фигуры и снятие выбора по Escape.
    sq('e1').focus();
    fireEvent.click(sq('e1'), { detail: 0 });
    expect(useBoardStore.getState().input.selected).toBe('e1');
    expect(screen.getByTestId('board-live-region')).toHaveTextContent('Выбрано: e1, белый король');
    fireEvent.keyDown(sq('e1'), { key: 'Escape' });
    expect(useBoardStore.getState().input).toEqual(EMPTY_INPUT);

    // Короткая рокировка клавиатурой (e1 → g1).
    fireEvent.click(sq('e1'), { detail: 0 });
    fireEvent.keyDown(sq('e1'), { key: 'ArrowRight' });
    fireEvent.keyDown(sq('f1'), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(sq('g1'));
    fireEvent.click(sq('g1'), { detail: 0 });
    expect(useBoardStore.getState().lastSan).toBe('O-O');
    expect(screen.getByTestId('board-live-region')).toHaveTextContent('Ход O-O. Ход чёрных.');

    // Чёрный король делает ход, белая пешка превращается на a8 через клавиатурное меню.
    const bm = rules.move('e8d8')!;
    act(() => useBoardStore.getState().playMove([bm.uci, bm.san]));
    fireEvent.click(sq('a7'), { detail: 0 });
    fireEvent.click(sq('a8'), { detail: 0 });
    const queenBtn = screen.getByRole('button', { name: 'Ферзь' });
    expect(document.activeElement).toBe(queenBtn);
    await act(async () => {
      fireEvent.click(queenBtn);
    });
    expect(useBoardStore.getState().lastSan).toBe('a8=Q+');
    expect(screen.getByTestId('board-live-region')).toHaveTextContent('Ход a8=Q+, шах. Ход чёрных.');
  });

  it('стрелки внутри доски не листают разбор, а вне доски — листают', () => {
    const g = scholarGame();
    useReviewStore.getState().prepare(g);
    useReviewStore.getState().openReview();
    useReviewStore.getState().setTab('moves');
    useBoardStore.getState().setOnSquare(vi.fn());

    function Harness() {
      useReviewKeys();
      return (
        <>
          <ChessBoard />
          <button type="button" data-testid="outside">
            Вне доски
          </button>
        </>
      );
    }

    render(<Harness />);
    expect(useReviewStore.getState().cursor.ply).toBe(7);

    // Фокус на клетке доски: ArrowLeft двигает фокус по доске и НЕ листает разбор.
    sq('e2').focus();
    fireEvent.keyDown(sq('e2'), { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(sq('d2'));
    expect(useReviewStore.getState().cursor.ply).toBe(7);

    // Фокус вне доски: ArrowLeft листает разбор.
    const outside = screen.getByTestId('outside');
    outside.focus();
    fireEvent.keyDown(outside, { key: 'ArrowLeft' });
    expect(useReviewStore.getState().cursor.ply).toBe(6);
  });
});
