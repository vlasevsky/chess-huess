import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { HistoryBanner, useHistoryControls, useHistoryView } from './historyView';

function Harness({ total, enabled = true }: { total: number; enabled?: boolean }) {
  useHistoryControls(total, enabled);
  return <HistoryBanner />;
}

beforeEach(() => {
  useHistoryView.setState({ viewPly: null });
});

describe('Просмотр истории во время партии (CHE-109)', () => {
  it('стрелки ← / → / End / Esc переключают полуход и возвращают к живой позиции', () => {
    render(<Harness total={4} />);
    expect(screen.queryByTestId('history-banner')).toBeNull();

    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(useHistoryView.getState().viewPly).toBe(3);
    expect(screen.getByTestId('history-banner')).toHaveTextContent('Вы смотрите ход 2');

    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(useHistoryView.getState().viewPly).toBe(2);

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(useHistoryView.getState().viewPly).toBe(3);

    fireEvent.keyDown(window, { key: 'End' });
    expect(useHistoryView.getState().viewPly).toBeNull();
    expect(screen.queryByTestId('history-banner')).toBeNull();
  });

  it('кнопка «Вернуться» и новый ход сбрасывают просмотр истории', () => {
    const { rerender } = render(<Harness total={4} />);
    act(() => useHistoryView.getState().view(1, 4));
    expect(screen.getByTestId('history-banner')).toHaveTextContent('Вы смотрите ход 1');

    fireEvent.click(screen.getByRole('button', { name: 'Вернуться' }));
    expect(useHistoryView.getState().viewPly).toBeNull();

    act(() => useHistoryView.getState().view(2, 4));
    expect(useHistoryView.getState().viewPly).toBe(2);
    // Пришёл новый ход соперника — возврат к живой позиции.
    rerender(<Harness total={5} />);
    expect(useHistoryView.getState().viewPly).toBeNull();
  });
});
