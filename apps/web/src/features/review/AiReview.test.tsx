import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBoardStore } from '@/components/board/game/boardStore';

vi.mock('@/components/board/GameBoard', () => ({
  GameBoard: ({ orientation = 'w' }: { orientation?: string }) => <div data-testid="scene-stub" data-orientation={orientation} />,
}));
const bestMove = vi.fn<(fen: string) => Promise<string>>();
vi.mock('@/features/ai/engine', () => ({
  aiEngine: () => ({ bestMove, evaluate: vi.fn(), dispose: vi.fn() }),
  disposeAiEngine: vi.fn(),
}));

import { AiGame, MAX_THINK_MS } from '@/features/ai/AiGame';
import { useAiStore } from '@/features/ai/aiStore';
import { useAlbumStore } from '@/features/album/albumStore';
import { setReviewAnalyzer, useReviewStore } from './reviewStore';
import { scholarAnalysis, scholarGame } from './testing';

const analyze = vi.fn((pgn: string) => {
  void pgn;
  return Promise.resolve(scholarAnalysis());
});

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  analyze.mockClear();
  setReviewAnalyzer(analyze);
  useAiStore.getState().toSetup();
  useAiStore.getState().setLevel(3);
  useAiStore.getState().setColorChoice('w');
});
afterEach(() => {
  setReviewAnalyzer(null);
  vi.useRealTimers();
});

const square = (sq: string) => act(() => useBoardStore.getState().onSquare?.(sq));
const think = () => act(async () => vi.advanceTimersByTimeAsync(MAX_THINK_MS));

async function playScholar() {
  for (const reply of ['e7e5', 'b8c6', 'g8f6']) bestMove.mockResolvedValueOnce(reply);
  render(<AiGame />);
  fireEvent.click(screen.getByRole('button', { name: 'Начать партию' }));
  for (const [from, to] of [['e2', 'e4'], ['f1', 'c4'], ['d1', 'h5']] as const) {
    square(from);
    square(to);
    await think();
  }
  square('h5');
  square('f7');
  await act(async () => {});
}

describe('Game Review против ИИ', () => {
  it.each([
    ['свой «Блестящий» ход в победе открывает Огонька', 6, true],
    ['«Блестящий» ход соперника — нет', 5, false],
  ])('%s', async (_, index, opened) => {
    useAlbumStore.setState({ owned: [1], unseen: false });
    const analysis = scholarAnalysis();
    analysis.moves[index]!.classification = 'brilliant';
    analyze.mockResolvedValueOnce(analysis);
    await playScholar();
    expect(useAlbumStore.getState().owned.includes(18)).toBe(opened);
    fireEvent.click(screen.getByRole('button', { name: 'Итоги и разбор' }));
    expect(screen.getAllByTestId('album-new')).toHaveLength(opened ? 2 : 1); // Бро за победу над Хитрецом — всегда
  });

  it('мат → итог с «Разобрать партию», разбор уже в фоне → экран разбора', async () => {
    await playScholar();
    expect(useAiStore.getState().phase).toBe('over');
    expect(analyze).toHaveBeenCalledTimes(1);
    expect(analyze.mock.calls[0]![0]).toBe(scholarGame().pgn);
    fireEvent.click(screen.getByRole('button', { name: 'Итоги и разбор' }));
    fireEvent.click(screen.getByRole('button', { name: 'Разобрать партию' }));
    expect(screen.getByRole('heading', { name: 'Разбор партии' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Итог партии' })).toBeNull();
    expect(screen.getByTestId('review-b')).toHaveTextContent('Хитрец');
    expect(screen.getByText(/мат · 4 хода/)).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(useBoardStore.getState().ply).toBe(6);

    // «Реванш» из подвала разбора: новая партия тем же уровнем другим цветом, разбор закрыт и забыт.
    const before = useAiStore.getState().me;
    fireEvent.click(screen.getByRole('button', { name: 'Реванш' }));
    expect(useAiStore.getState().phase).toBe('playing');
    expect(useAiStore.getState().me).toBe(before === 'w' ? 'b' : 'w');
    expect(useReviewStore.getState()).toMatchObject({ open: false, game: null });
    expect(screen.queryByRole('heading', { name: 'Разбор партии' })).toBeNull();
  });

  it('сдача на 1-м ходу — короткая партия, без разбора', async () => {
    bestMove.mockResolvedValueOnce('e7e5');
    render(<AiGame />);
    fireEvent.click(screen.getByRole('button', { name: 'Начать партию' }));
    square('e2');
    square('e4');
    await think();
    act(() => useAiStore.getState().resign());
    fireEvent.click(screen.getByRole('button', { name: 'Итоги' }));
    expect(screen.getByRole('dialog', { name: 'Итог партии' })).toHaveTextContent('Разбор доступен со второго хода белых');
    expect(screen.queryByRole('button', { name: 'Разобрать партию' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Реванш' })).toHaveClass('primary');
    expect(analyze).not.toHaveBeenCalled();
  });
});
