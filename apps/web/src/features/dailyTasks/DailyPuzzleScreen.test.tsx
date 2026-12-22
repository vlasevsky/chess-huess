import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBoardStore } from '@/components/board/game/boardStore';
import { useBrainStore } from '@/features/shop/brainStore';
import { DailyPuzzleScreen } from './DailyPuzzleScreen';
import { useDailyTasksStore } from './dailyTasksStore';
import { getDailyPuzzle } from './puzzlesDb';

const DAY = '2026-12-22';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 22, 23, 59, 0));
  localStorage.clear();
  useBrainStore.setState({ balance: 100, shopOpen: false });
  useDailyTasksStore.setState({ date: null, chosenDifficulty: null, solved: false, hintUsed: false, modalOpen: false });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const click = (sq: string) => act(() => useBoardStore.getState().onSquare?.(sq as never));

describe('/tasks', () => {
  it('без выбранной сложности задачу не показывает и предлагает выбрать', () => {
    render(<DailyPuzzleScreen />);
    expect(screen.queryByTestId('puzzle-hint-btn')).toBeNull();
    act(() => screen.getByRole('button', { name: 'Выбрать задачу' }).click());
    expect(useDailyTasksStore.getState().modalOpen).toBe(true);
  });

  it('вчерашняя решённая задача не выдаётся за сегодняшнюю', () => {
    useDailyTasksStore.setState({ date: '2026-12-21', chosenDifficulty: 'hard', solved: true });
    render(<DailyPuzzleScreen />);
    expect(screen.queryByText('Задача дня выполнена!')).toBeNull();
    expect(screen.getByRole('button', { name: 'Выбрать задачу' })).toBeTruthy();
  });

  it('мат начисляет награду один раз', () => {
    useDailyTasksStore.setState({ date: DAY, chosenDifficulty: 'easy' });
    render(<DailyPuzzleScreen />);
    const [uci] = getDailyPuzzle(DAY, 'easy').solution;
    click(uci!.slice(0, 2));
    click(uci!.slice(2, 4));
    expect(screen.getByText('Задача дня выполнена!')).toBeTruthy();
    expect(useBrainStore.getState().balance).toBe(115);
    expect(useDailyTasksStore.getState().markSolved()).toBe(0);
  });

  it('в 00:00 открытый экран сбрасывается на выбор новой задачи', () => {
    useDailyTasksStore.setState({ date: DAY, chosenDifficulty: 'medium' });
    render(<DailyPuzzleScreen />);
    expect(screen.getByTestId('puzzle-hint-btn')).toBeTruthy();
    act(() => vi.advanceTimersByTime(62_000));
    expect(screen.queryByTestId('puzzle-hint-btn')).toBeNull();
    expect(screen.getByRole('button', { name: 'Выбрать задачу' })).toBeTruthy();
  });
});
