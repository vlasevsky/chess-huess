import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBoardStore } from '@/components/board/game/boardStore';

// WebGL в jsdom нет — подменяем саму сцену.
vi.mock('@/components/board/GameBoard', () => ({
  GameBoard: ({ orientation }: { orientation?: string }) => <div data-testid="scene-stub" data-orientation={orientation} />,
}));

import { LocalGame } from './LocalGame';
import { LOCAL_GAME_KEY, useLocalStore } from './localStore';

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  useLocalStore.getState().toSetup();
  useLocalStore.getState().setPreset('5+0');
});
afterEach(() => vi.useRealTimers());

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('LocalGame', () => {
  it('настройка: чипсы таймера, по умолчанию 5+0, старт партии с часами', () => {
    render(<LocalGame />);
    const chips = screen.getAllByRole('radio');
    expect(chips.map((c) => c.parentElement?.textContent)).toEqual(['1+1', '3+2', '5+0', '10+0', 'Без лимита']);
    expect(screen.getByRole('radio', { name: '5+0' })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: '3+2' }));
    click('Начать партию');
    expect(screen.getByRole('timer', { name: 'Часы: белые' })).toHaveTextContent('3:00');
    expect(screen.getByRole('timer', { name: 'Часы: чёрные' })).toHaveTextContent('3:00');
    expect(screen.getByText('Ход белых')).toBeInTheDocument();
    // Белые всегда внизу.
    expect(screen.getByTestId('plate-w')).toHaveClass('bottom');
    expect(screen.getByTestId('scene-stub')).toHaveAttribute('data-orientation', 'w');
  });

  it('на выбор три аватарки, а не весь альбом (CHE-184)', () => {
    render(<LocalGame />);
    for (const side of ['Белые', 'Чёрные'])
      expect(within(screen.getByRole('group', { name: `Аватар: ${side}` })).getAllByRole('button')).toHaveLength(3);
  });

  it('«Без лимита» — часы скрыты', () => {
    render(<LocalGame />);
    fireEvent.click(screen.getByRole('radio', { name: 'Без лимита' }));
    click('Начать партию');
    expect(screen.queryByRole('timer')).toBeNull();
  });

  it('ход кликами по доске, часы идут после первых ходов обеих сторон', () => {
    render(<LocalGame />);
    click('Начать партию');
    const square = (sq: string) => act(() => useBoardStore.getState().onSquare?.(sq));
    square('e2');
    square('e4');
    square('e7');
    square('e5');
    expect(useLocalStore.getState().moves.map((m) => m.san)).toEqual(['e4', 'e5']);
    expect(screen.getByText('Ход белых')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(31_000));
    expect(screen.getByRole('timer', { name: 'Часы: белые' })).toHaveTextContent('4:29');
    expect(screen.getByRole('timer', { name: 'Часы: чёрные' })).toHaveTextContent('5:00');
  });

  it('сдача через вопрос «Сдаться?» → итог поверх доски → «Новая партия» — к выбору таймера', () => {
    render(<LocalGame />);
    click('Начать партию');
    click('Сдаться');
    const question = screen.getByRole('alertdialog', { name: 'Сдаться?' });
    expect(question).toHaveTextContent('Сдаются белые, побеждают чёрные.');
    fireEvent.click(within(question).getByRole('button', { name: 'Сдаться' }));
    expect(screen.getByRole('dialog', { name: 'Итог партии' })).toHaveTextContent('Белые сдались');
    expect(screen.queryByRole('button', { name: 'Сдаться' })).toBeNull();
    click('Изменить');
    expect(screen.getByRole('form', { name: 'Вдвоём на одном экране' })).toBeInTheDocument();
  });

  it('крестик сворачивает итог, «Итог партии» возвращает, новая партия — снова открыт (CHE-71)', () => {
    const { container } = render(<LocalGame />);
    click('Начать партию');
    click('Сдаться');
    fireEvent.click(within(screen.getByRole('alertdialog', { name: 'Сдаться?' })).getByRole('button', { name: 'Сдаться' }));
    expect(container.querySelector('.panel-over-layer')).not.toBeNull();
    expect(container.querySelector('.board-dim')).toBeNull();
    click('Закрыть итог');
    expect(screen.queryByRole('dialog', { name: 'Итог партии' })).toBeNull();
    // Доска без затемнения: видна финальная позиция.
    expect(container.querySelector('.board-dim')).toBeNull();
    expect(screen.getByRole('button', { name: 'Итог партии' })).toHaveFocus();
    click('Итог партии');
    expect(screen.getByRole('dialog', { name: 'Итог партии' })).toHaveTextContent('Белые сдались');
    expect(screen.queryByRole('button', { name: 'Итог партии' })).toBeNull();
    // Esc тоже сворачивает.
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Итог партии' })).toBeNull();
    // Следующая партия заканчивается — карточка снова показывается сама.
    act(() => useLocalStore.getState().start());
    act(() => useLocalStore.getState().resign());
    expect(screen.getByRole('dialog', { name: 'Итог партии' })).toBeInTheDocument();
  });

  it('флаг: итог «Победа чёрных — время»', () => {
    render(<LocalGame />);
    fireEvent.click(screen.getByRole('radio', { name: '1+1' }));
    click('Начать партию');
    act(() => {
      useLocalStore.getState().move('e2e4');
      useLocalStore.getState().move('e7e5');
    });
    act(() => vi.advanceTimersByTime(61_200));
    const card = screen.getByRole('dialog', { name: 'Итог партии' });
    // Лента называет победителя, подпись — причину.
    expect(within(card).getByRole('heading', { name: 'Победа чёрных' })).toBeInTheDocument();
    expect(card).toHaveTextContent('Время');
    expect(screen.getByRole('timer', { name: 'Часы: белые' })).toHaveTextContent('0.0');
  });

  it('незаконченная партия восстанавливается при открытии /local', () => {
    localStorage.setItem(
      LOCAL_GAME_KEY,
      JSON.stringify({ v: 1, preset: '3+2', moves: ['e2e4'], clock: { w: 182_000, b: 180_000, running: false } }),
    );
    render(<LocalGame />);
    expect(screen.getByText('Ход чёрных')).toBeInTheDocument();
    expect(screen.getByRole('timer', { name: 'Часы: белые' })).toHaveTextContent('3:02');
  });

  it('взятые фигуры и перевес на плашке взявшего', () => {
    render(<LocalGame />);
    click('Начать партию');
    expect(screen.queryByTestId('material-w')).toBeNull();
    act(() => {
      for (const m of ['e2e4', 'd7d5', 'e4d5', 'd8d5', 'b1c3', 'd5g2', 'f1g2']) useLocalStore.getState().move(m);
    });
    expect(screen.getByTestId('plate-w')).toContainElement(screen.getByTestId('material-w'));
    expect(screen.getByRole('img', { name: 'Взято: пешка, ферзь. Перевес +8' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Взято: пешка ×2' })).toBeInTheDocument();
    expect(screen.getByTestId('plate-b')).toContainElement(screen.getByTestId('material-b'));
  });
});
