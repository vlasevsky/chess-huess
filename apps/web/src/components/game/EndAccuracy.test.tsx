import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { SideSummary } from '@chess/chess-core';
import { useReviewStore } from '@/features/review/reviewStore';
import { EndAccuracy, type EndSummary } from './EndAccuracy';

const summary: EndSummary = {
  players: { w: { name: 'Рада', avatar: 'm01' }, b: { name: 'Боря', avatar: 'm02' } } as unknown as EndSummary['players'],
  me: 'b',
  result: '0-1',
  plies: 8,
};
const side = (accuracy: number | null, classCounts: Partial<SideSummary['classCounts']> = {}) => ({ accuracy, classCounts }) as SideSummary;
const review = (state: object) => act(() => useReviewStore.setState(state as never));

beforeEach(() => useReviewStore.getState().reset());

describe('точность в итоге партии (CHE-287)', () => {
  it('у каждого цвета своё: число или «—» с причиной; мой цвет слева', () => {
    render(<EndAccuracy {...summary} />);
    review({ game: {}, status: 'done', summary: { w: side(null, { book: 4 }), b: side(87.4) } });
    expect(screen.getByTestId('end-accuracy-b')).toHaveTextContent('87%');
    expect(screen.getByTestId('end-accuracy-w')).toHaveTextContent('—');
    expect(screen.getByTestId('end-accuracy-why-w')).toHaveTextContent('Все ходы книжные');
    expect(screen.queryByTestId('end-accuracy-why-b')).toBeNull();
    expect(screen.getByText('Боря').compareDocumentPosition(screen.getByText('Рада')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Точность · чёрные: 87%' })).toBeInTheDocument();
  });

  it('пока считается — без процентов и нулей', () => {
    render(<EndAccuracy {...summary} />);
    review({ game: {}, status: 'loading', summary: null });
    expect(screen.getByRole('img', { name: 'Точность · белые: считаем' })).toHaveTextContent(/^$/);
    expect(screen.queryByTestId('end-note')).toBeNull();
  });

  it('сбой: «—» у обоих и что делать', () => {
    render(<EndAccuracy {...summary} />);
    review({ game: {}, status: 'error', summary: null });
    expect(screen.getByTestId('end-accuracy-w')).toHaveTextContent('—');
    expect(screen.getByTestId('end-accuracy-b')).toHaveTextContent('—');
    expect(screen.getByTestId('end-note')).toHaveTextContent('Точность не посчиталась. Повторить можно в разборе.');
  });

  it('разбора нет: игроки без чисел и объяснение', () => {
    render(<EndAccuracy {...summary} />);
    expect(screen.getByRole('group', { name: 'Игроки' })).toHaveTextContent('Партия короткая: точность и разбор есть со второго хода.');
    expect(screen.queryByTestId('end-accuracy-w')).toBeNull();
  });
});
