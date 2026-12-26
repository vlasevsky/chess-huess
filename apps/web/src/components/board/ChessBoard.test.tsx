import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSettings } from '@/features/settings/settingsStore';
import { useBoardStore } from './game/boardStore';
import { ChessBoard, HINT_MS, pieceAriaName } from './ChessBoard';
import { BoardBackground } from './BoardBackground';
import { GameBoard } from './GameBoard';
import { cancelDrag } from './game/dragStore';
import { MASTER_HALL_PIECES, useBoardTheme } from './theme';

afterEach(() => {
  const s = useBoardStore.getState();
  s.setOnSquare(null);
  s.setOrientation('w');
  s.loadMoves([]);
  cancelDrag();
});

describe('ChessBoard', () => {
  it('показывает позицию из sceneStore и подсвечивает последний ход', () => {
    useBoardStore.getState().loadMoves([['e2e4', 'e4']]);
    render(<ChessBoard />);
    expect(screen.getAllByRole('button')).toHaveLength(64);
    expect(screen.getByRole('button', { name: 'e4, белая пешка' })).toHaveClass('last');
    expect(screen.getByRole('button', { name: 'e2' })).toHaveClass('last');
    expect(screen.getByRole('button', { name: 'e8, чёрный король' })).toBeInTheDocument();
  });

  it('шах и мат: отметка и имя клетки короля, при пате и после ответа их нет (CHE-284)', () => {
    const board = useBoardStore.getState();
    const { container } = render(<ChessBoard />);
    act(() => board.loadFen('4k3/8/8/8/8/8/8/K2R4 w - -', [['d1e1', 'Re1+']]));
    expect(screen.getByRole('button', { name: 'e8, чёрный король, шах' })).toHaveClass('check');
    expect(container.querySelectorAll('.cb-alert')).toHaveLength(1);
    act(() => board.playMove(['e8d8', 'Kd8']));
    expect(container.querySelector('.cb-alert')).toBeNull();

    act(() => board.loadFen('k7/8/1K6/8/8/8/8/7R w - -', [['h1h8', 'Rh8#']]));
    // На левой вертикали слева стоит цифра: значок справа.
    expect(screen.getByRole('button', { name: 'a8, чёрный король, мат' }).querySelector('.cb-alert')).toHaveClass('right');

    act(() => board.loadFen('k7/8/1K6/8/8/8/8/2Q5 w - -', [['c1c7', 'Qc7']]));
    expect(screen.getByRole('button', { name: 'a8, чёрный король' })).not.toHaveClass('check');
    expect(container.querySelector('.cb-alert')).toBeNull();
    expect(container.querySelectorAll('.cb-sq.last')).toHaveLength(2);
  });

  it('без обработчика клетки неактивны, с обработчиком клик уходит в onSquare', () => {
    const { rerender } = render(<ChessBoard />);
    expect(screen.getByRole('button', { name: 'e2, белая пешка' })).toBeDisabled();

    const onSquare = vi.fn();
    useBoardStore.getState().setOnSquare(onSquare);
    rerender(<ChessBoard />);
    fireEvent.click(screen.getByRole('button', { name: 'e2, белая пешка' }));
    expect(onSquare).toHaveBeenCalledWith('e2');
  });

  it('предход: янтарная подсветка, снимается ПКМ и Esc; позиция целиком его сбрасывает (CHE-62)', () => {
    useBoardStore.getState().loadMoves([['e2e4', 'e4']]);
    useBoardStore.getState().setPremove(['g1', 'f3']);
    useBoardStore.getState().setInput({ selected: 'b1', targets: ['c3', 'a3'], premove: true });
    const { container } = render(<ChessBoard />);
    expect(screen.getByRole('button', { name: 'g1, белый конь' })).toHaveClass('premove');
    expect(screen.getByRole('button', { name: 'f3' })).toHaveAttribute('data-premove', 'to');
    expect(screen.getByRole('button', { name: 'b1, белый конь' })).toHaveClass('selected', 'pre');
    expect(screen.getByRole('button', { name: 'c3' })).toHaveClass('target', 'pre');

    const menu = fireEvent.contextMenu(screen.getByRole('button', { name: 'c3' }));
    expect(menu).toBe(false); // контекстное меню браузера не открылось
    expect(useBoardStore.getState().premove).toBeNull();
    expect(useBoardStore.getState().input.selected).toBeNull();
    expect(container.querySelector('.premove')).toBeNull();
    // ПКМ на доске подавляет контекстное меню браузера (используется для стрелок и отмены предхода).
    expect(fireEvent.contextMenu(screen.getByRole('button', { name: 'c3' }))).toBe(false);

    act(() => useBoardStore.getState().setPremove(['e4', 'e5']));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(useBoardStore.getState().premove).toBeNull();

    act(() => useBoardStore.getState().setPremove(['e4', 'e5']));
    act(() => useBoardStore.getState().playMove(['e7e5', 'e5']));
    expect(useBoardStore.getState().premove).toEqual(['e4', 'e5']); // ход соперника предход не трогает
    act(() => useBoardStore.getState().loadMoves([['e2e4', 'e4']]));
    expect(useBoardStore.getState().premove).toBeNull(); // реконнект, восстановление
  });

  it('Esc снимает выбор и подсказку, но не под открытым окном; подсказка исчезает сама (CHE-282)', () => {
    vi.useFakeTimers();
    const board = useBoardStore.getState;
    board().setOnSquare(vi.fn());
    render(<ChessBoard />);
    const select = () =>
      act(() => {
        board().setInput({ selected: 'g1', targets: ['f3', 'h3'] });
        board().setHint('Этой фигурой сюда нельзя');
      });
    select();
    const dialog = document.createElement('div');
    dialog.setAttribute('aria-modal', 'true');
    document.body.append(dialog);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(board().input.selected).toBe('g1');
    dialog.remove();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(board().input).toEqual({ selected: null, targets: [] });
    expect(board().hint).toBeNull();

    select();
    act(() => void vi.advanceTimersByTime(HINT_MS));
    expect(board().hint).toBeNull();
    expect(board().input.selected).toBe('g1'); // выбор остаётся
    vi.useRealTimers();
  });

  it('показывает выбор и цели хода', () => {
    useBoardStore.getState().setInput({ selected: 'g1', targets: ['f3', 'h3'] });
    render(<ChessBoard />);
    expect(screen.getByRole('button', { name: 'g1, белый конь' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'f3' })).toHaveClass('target');
  });

  it('«Показывать доступные ходы» выкл. — цели хода не подсвечиваются', () => {
    useBoardStore.getState().setInput({ selected: 'e2', targets: ['e3', 'e4'] });
    const { rerender } = render(<ChessBoard />);
    expect(screen.getByRole('button', { name: 'e4' })).toHaveClass('target');
    useSettings.getState().setShowMoves(false);
    rerender(<ChessBoard />);
    expect(screen.getByRole('button', { name: 'e4' })).not.toHaveClass('target');
    expect(screen.getByRole('button', { name: 'e2, белая пешка' })).toHaveClass('selected');
    useSettings.getState().setShowMoves(true);
    useBoardStore.getState().setInput({ selected: null, targets: [] });
  });
});

describe('ChessBoard: ввод указателем и слои', () => {
  it('нажатие на фигуру выбирает её через onSquare (клик-клик и начало drag)', () => {
    const onSquare = vi.fn((sq: string) => useBoardStore.getState().setInput({ selected: sq, targets: ['e4'] }));
    useBoardStore.getState().setOnSquare(onSquare);
    render(<ChessBoard />);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'e2, белая пешка' }), { button: 0, pointerId: 1 });
    expect(onSquare).toHaveBeenCalledWith('e2');
    // Клик после pointerdown (detail ≥ 1) не дублирует ход.
    fireEvent.click(screen.getByRole('button', { name: 'e2, белая пешка' }), { detail: 1 });
    expect(onSquare).toHaveBeenCalledTimes(1);
  });

  it('фигуры — отдельный слой, по умолчанию анимированные SVG, набор меняется на лету', () => {
    const { container } = render(<ChessBoard />);
    expect(container.querySelectorAll('.cb-piece')).toHaveLength(32);
    expect(container.querySelector('[data-piece="wk"] svg.mp-svg')).not.toBeNull();
    act(() => useBoardTheme.getState().setLayer('pieces', { id: 'test', src: (c, k) => `/t/${c}${k}.svg` }));
    expect(container.querySelector('[data-piece="wk"] img')).toHaveAttribute('src', '/t/wk.svg');
    act(() => useBoardTheme.getState().setLayer('pieces', MASTER_HALL_PIECES));
  });

  it('ход двигает фигуру transform-ом, а не пересозданием', () => {
    const { container } = render(<ChessBoard />);
    const pawn = container.querySelector<HTMLElement>('[data-piece="wp"][style*="translate(400%, 600%)"]');
    expect(pawn).not.toBeNull();
    act(() => useBoardStore.getState().playMove(['e2e4', 'e4']));
    expect(pawn!.style.transform).toBe('translate(400%, 400%)');
    expect(Number.parseInt(pawn!.style.transitionDuration)).toBeGreaterThan(0);
  });

  it('координаты рисуются кодом и разворачиваются за чёрных', () => {
    useBoardStore.getState().setOrientation('b');
    const { container } = render(<ChessBoard />);
    expect([...container.querySelectorAll('.cb-c-file')].map((n) => n.textContent).join('')).toBe('hgfedcba');
    expect([...container.querySelectorAll('.cb-c-rank')].map((n) => n.textContent).join('')).toBe('12345678');
    expect(screen.getAllByRole('button')[0]).toHaveAccessibleName(/^h1/);
  });

  it('меню превращения над клеткой, клик мимо отменяет ход', async () => {
    render(<ChessBoard />);
    let answer: Promise<unknown>;
    act(() => {
      answer = useBoardStore.getState().askPromotion({ from: 'e7', to: 'e8', color: 'w' });
    });
    expect(screen.getByRole('dialog', { name: 'Превращение пешки' })).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByTestId('promotion-backdrop'));
    await expect(answer!).resolves.toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('GameBoard', () => {
  it('проп orientation разворачивает доску за чёрных, по умолчанию белые внизу', () => {
    const { rerender } = render(<GameBoard orientation="b" />);
    expect(useBoardStore.getState().orientation).toBe('b');
    expect(screen.getAllByRole('button')[0]).toHaveAccessibleName(/^h1/);
    rerender(<GameBoard />);
    expect(useBoardStore.getState().orientation).toBe('w');
  });

  it('фон — отдельный слой темы', () => {
    const { container } = render(<BoardBackground />);
    expect(container.querySelector('.board-bg')).toHaveAttribute('data-layer', 'master-hall');
  });

  it('pieceAriaName (CHE-79): правильный род для всех 12 комбинаций цвет × фигура', () => {
    expect(pieceAriaName('w', 'k')).toBe('белый король');
    expect(pieceAriaName('w', 'q')).toBe('белый ферзь');
    expect(pieceAriaName('w', 'r')).toBe('белая ладья');
    expect(pieceAriaName('w', 'b')).toBe('белый слон');
    expect(pieceAriaName('w', 'n')).toBe('белый конь');
    expect(pieceAriaName('w', 'p')).toBe('белая пешка');
    expect(pieceAriaName('b', 'k')).toBe('чёрный король');
    expect(pieceAriaName('b', 'q')).toBe('чёрный ферзь');
    expect(pieceAriaName('b', 'r')).toBe('чёрная ладья');
    expect(pieceAriaName('b', 'b')).toBe('чёрный слон');
    expect(pieceAriaName('b', 'n')).toBe('чёрный конь');
    expect(pieceAriaName('b', 'p')).toBe('чёрная пешка');
  });
});
