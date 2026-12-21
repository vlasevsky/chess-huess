import { act, fireEvent, render, screen } from '@testing-library/react';
import type { Analysis } from '@chess/contract';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBoardStore } from '@/components/board/game/boardStore';
import { setReviewAnalyzer, useReviewStore } from '@/features/review/reviewStore';
import { scholarAnalysis, scholarGame } from '@/features/review/testing';
import { clearHistory, recordHistoryGame } from './historyStore';
import { HistoryScreen } from './HistoryScreen';

let finish: ((a: Analysis) => void) | null = null;

beforeEach(() => {
  clearHistory();
  setReviewAnalyzer(
    () =>
      new Promise<Analysis>((resolve) => {
        finish = resolve;
      }),
  );
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  clearHistory();
  useReviewStore.getState().reset();
  useBoardStore.getState().reset();
  setReviewAnalyzer(null);
  vi.restoreAllMocks();
});

describe('HistoryScreen', () => {
  it('клик по партии из истории запускает разбор без сброса и показывает итоги', async () => {
    const g = scholarGame();
    recordHistoryGame({
      id: 'test-1',
      mode: 'ai',
      me: 'w',
      white: { name: 'Игрок', avatar: 1 },
      black: { name: 'Ученик', avatar: { aiLevel: 1 } },
      result: g.result,
      endReason: g.endReason,
      ucis: g.plies.map((p) => p.uci),
      initialFen: g.initialFen,
      meta: '4 хода · без часов',
    });

    render(<HistoryScreen />);
    fireEvent.click(screen.getByRole('button', { name: /Ученик/ }));

    expect(screen.getByRole('status')).toHaveTextContent('Разбираем партию…0 из 7');
    await act(async () => finish!(scholarAnalysis(g)));
    expect(screen.getByTestId('review-w')).toHaveTextContent('%');
    expect(screen.getByTestId('cat-blunder')).toHaveTextContent(/^0.*Зевки1$/);
  });
});
