// Один класс — одно название, один значок и один цвет: партия и разбор, компьютер и телефон (CHE-249).
import { act, render, screen, within } from '@testing-library/react';
import { MOVE_CLASSES, type MoveClass } from '@chess/contract';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/features/ai/engine', () => ({ aiEngine: () => ({ bestMove: () => new Promise(() => {}), evaluate: vi.fn(), dispose: vi.fn() }), disposeAiEngine: vi.fn() }));
vi.mock('next/navigation', async (original) => ({ ...(await original()), useRouter: () => ({ push: vi.fn() }) }));

import { useBoardStore } from '@/components/board/game/boardStore';
import { PHONE_QUERY } from '@/components/layout/usePhone';
import { AiGame } from '@/features/ai/AiGame';
import { useAiStore } from '@/features/ai/aiStore';
import { ReviewPanel } from '@/features/review/Review';
import { setReviewAnalyzer, useReviewStore } from '@/features/review/reviewStore';
import { fakeAnalysis, scholarGame } from '@/features/review/testing';
import { checkKey } from './moveCheckStore';

const LABEL: Record<MoveClass, string> = {
  brilliant: 'Блестящий',
  great: 'Великолепный',
  best: 'Лучший',
  excellent: 'Отличный',
  good: 'Хороший',
  book: 'Книжный',
  inaccuracy: 'Неточность',
  mistake: 'Ошибка',
  miss: 'Промах',
  blunder: 'Зевок',
  forced: 'Вынужденный',
};
const SCREENS = ['компьютер', 'телефон'] as const;
const CASES = SCREENS.flatMap((where) => MOVE_CLASSES.map((cls) => [where, cls, LABEL[cls]] as const));

const setScreen = (where: (typeof SCREENS)[number]) =>
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: where === 'телефон' && query === PHONE_QUERY, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
const iconOf = (el: Element | null) => el?.querySelector('img')?.getAttribute('src');
const rateOf = (el: Element | null) => (el as HTMLElement | null)?.style.getPropertyValue('--rate');

beforeEach(() => {
  localStorage.clear();
  useAiStore.getState().toSetup();
});
afterEach(() => {
  useReviewStore.getState().reset();
  useBoardStore.getState().reset();
  setReviewAnalyzer(null);
  vi.unstubAllGlobals();
});

describe.each(CASES)('%s, %s', (where, cls, label) => {
  const icon = `/assets/badges/${cls}.png?v=2`;
  const color = `var(--color-class-${cls})`;

  it(`партия: «${label}» в строке оценки, на клетке и в списке ходов`, () => {
    setScreen(where);
    localStorage.setItem('chess.ai', JSON.stringify({ v: 1, id: 'g1', level: 1, colorChoice: 'w', me: 'w', moves: ['e2e4', 'e7e5'] }));
    localStorage.setItem(checkKey('g1', 'w'), JSON.stringify({ v: 1, ply: 0, cls }));
    useAiStore.setState({ loaded: false });
    render(<AiGame />);

    const verdict = screen.getByTestId('move-check-verdict');
    expect(within(verdict).getByText(label, { exact: false })).toBeInTheDocument();
    expect(iconOf(verdict)).toBe(icon);
    const cell = document.querySelector('[data-mark-square="e4"]');
    const badge = cell?.querySelector('.rate-badge');
    expect(badge).toHaveAccessibleDescription(label);
    expect(within(badge as HTMLElement).getByText(label)).toBeInTheDocument();
    expect(iconOf(badge!)).toBe(icon);
    expect(rateOf(cell)).toBe(color);
    const inList = screen.getByTestId('move-badge-1');
    expect(inList).toHaveTextContent(label);
    expect(iconOf(inList)).toBe(icon);
  });

  it(`разбор: «${label}» в карточке хода`, async () => {
    setScreen(where);
    const game = scholarGame();
    setReviewAnalyzer(async () => fakeAnalysis(game, [{ cls, cp: 30 }]));
    useReviewStore.getState().prepare(game);
    await act(async () => {});
    act(() => useReviewStore.getState().openReview());
    // Смотрят чёрные: ход белых — один экран, без шагов своей ошибки.
    const player = { name: 'Игрок', avatar: 1 as const };
    render(<ReviewPanel players={{ w: player, b: player }} me="b" meta="" actions={null} />);
    act(() => useReviewStore.getState().setPly(1));

    const card = screen.getByTestId('review-current');
    const word = card.querySelector('.word');
    expect(word).toHaveTextContent(label);
    expect(rateOf(word)).toBe(color);
    expect(iconOf(card.querySelector('.rmark'))).toBe(icon);
  });
});

describe('ресурсы классов', () => {
  const tokens = readFileSync(path.resolve(__dirname, '../../styles/tokens.css'), 'utf8');
  it.each([...MOVE_CLASSES])('%s: есть картинка и токен цвета', (cls) => {
    expect(existsSync(path.resolve(__dirname, `../../../public/assets/badges/${cls}.png`))).toBe(true);
    expect(tokens).toMatch(new RegExp(`--color-class-${cls}:\\s*#`));
  });
});
