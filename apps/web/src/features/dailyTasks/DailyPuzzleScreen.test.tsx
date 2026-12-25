import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBoardStore } from '@/components/board/game/boardStore';
import { ALBUM_REWARDS, useAlbumRewards } from '@/features/album/albumRewards';
import { SECRET_MONSTERS, useAlbumStore } from '@/features/album/albumStore';
import { useBrainStore } from '@/features/shop/brainStore';
import { DailyPuzzleScreen } from './DailyPuzzleScreen';
import { useDailyTasksStore } from './dailyTasksStore';
import { getDailyPuzzle, isMatePuzzle } from './puzzlesDb';

const DAY = '2026-12-22';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 22, 23, 59, 0));
  localStorage.clear();
  useBrainStore.setState({ balance: 100, shopOpen: false });
  useAlbumStore.setState({ owned: [1], unseen: false, open: false });
  useDailyTasksStore.setState({
    date: null,
    chosenDifficulty: null,
    solved: false,
    hintUsed: false,
    lastMonster: null,
    modalOpen: false,
  });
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
    expect(useBrainStore.getState().balance).toBe(105);
    expect(useDailyTasksStore.getState().markSolved()).toBe(0);
  });

  it('сложная задача один раз даёт секретного монстра', () => {
    useDailyTasksStore.setState({ date: DAY, chosenDifficulty: 'hard' });
    render(<DailyPuzzleScreen />);
    expect(screen.getByText(/и монстр в альбом/)).toBeTruthy();
    act(() => void useDailyTasksStore.getState().markSolved());
    act(() => void useDailyTasksStore.getState().markSolved());
    const { owned } = useAlbumStore.getState();
    expect(owned).toHaveLength(2);
    expect(SECRET_MONSTERS.map((m) => m.no)).toContain(owned[1]);
    expect(screen.getByTestId('album-new')).toBeTruthy();
    expect(useBrainStore.getState().balance).toBe(120);
  });

  it('собраны все секретные монстры: сложная задача даёт только мозги и монстра не обещает', () => {
    const all = [1, ...SECRET_MONSTERS.map((m) => m.no)];
    useAlbumStore.setState({ owned: all });
    // Награды альбома за эти монстры получены раньше: здесь считаем только мозги за задачу.
    useAlbumRewards.setState({ claimed: ALBUM_REWARDS.map((r) => r.count) });
    useDailyTasksStore.setState({ date: DAY, chosenDifficulty: 'hard' });
    render(<DailyPuzzleScreen />);
    expect(screen.queryByText(/и монстр в альбом/)).toBeNull();
    act(() => void useDailyTasksStore.getState().markSolved());
    expect(useAlbumStore.getState().owned).toEqual(all);
    expect(screen.queryByTestId('album-new')).toBeNull();
    expect(useBrainStore.getState().balance).toBe(120);
  });

  it('лёгкая и средняя задачи монстра не дают', () => {
    for (const chosenDifficulty of ['easy', 'medium'] as const) {
      useDailyTasksStore.setState({ date: DAY, chosenDifficulty, solved: false });
      useDailyTasksStore.getState().markSolved();
    }
    expect(useAlbumStore.getState().owned).toEqual([1]);
  });

  it('задача на выигрыш: ничего не говорит о мате, после решения объявляет перевес', () => {
    // Ближайший день, когда лёгкая задача — не мат.
    let day = 1;
    const key = (d: number) => `2027-01-${String(d).padStart(2, '0')}`;
    while (isMatePuzzle(getDailyPuzzle(key(day), 'easy'))) day++;
    vi.setSystemTime(new Date(2027, 0, day, 12, 0, 0));
    useDailyTasksStore.setState({ date: key(day), chosenDifficulty: 'easy' });
    render(<DailyPuzzleScreen />);
    expect(screen.getByText(/Найди сильнейшее продолжение за/)).toBeTruthy();
    const [uci] = getDailyPuzzle(key(day), 'easy').solution;
    click(uci!.slice(0, 2));
    click(uci!.slice(2, 4));
    expect(screen.getByTestId('puzzle-feedback').textContent).toContain('Решающий перевес!');
    expect(useBrainStore.getState().balance).toBe(105);
  });

  it('после решения начисление показано на экране один раз', () => {
    useDailyTasksStore.setState({ date: DAY, chosenDifficulty: 'easy' });
    const { container } = render(<DailyPuzzleScreen />);
    const [uci] = getDailyPuzzle(DAY, 'easy').solution;
    click(uci!.slice(0, 2));
    click(uci!.slice(2, 4));
    expect(container.textContent!.match(/\+5 мозгов/g)).toHaveLength(1);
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
