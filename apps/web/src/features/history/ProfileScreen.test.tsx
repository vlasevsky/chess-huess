import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Analysis } from '@chess/contract';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBoardStore } from '@/components/board/game/boardStore';
import { setReviewAnalyzer, useReviewStore } from '@/features/review/reviewStore';
import { scholarAnalysis, scholarGame } from '@/features/review/testing';
import { clearHistory, recordHistoryGame } from './historyStore';
import { ProfileScreen } from './ProfileScreen';
import { entry, fail, fakeServer, game, seed, signIn, tokens, uuid } from './testing';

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

describe('ProfileScreen', () => {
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
      meta: '4 хода · без лимита',
    });

    render(<ProfileScreen />);
    fireEvent.click(screen.getByRole('button', { name: /Ученик/ }));

    expect(screen.getByTestId('review-progress')).toHaveTextContent('Запускаем движок…');
    await act(async () => finish!(scholarAnalysis(g)));
    expect(screen.getByTestId('review-w')).toHaveTextContent('%');
    expect(screen.getByTestId('cat-blunder')).toHaveTextContent(/^0.*Зевки1$/);
  });
});

describe('история и счёт аккаунта', () => {
  let server: ReturnType<typeof fakeServer>;
  const rows = () => within(screen.getByTestId('history-list')).getAllByRole('button');
  const ai = (n: number) =>
    game(uuid(n), {
      mode: 'vs_ai', whiteId: null, blackId: 'a', aiLevel: 4, pgn: '1. f3 e5 2. g4 Qh4#', result: '0-1', endReason: 'checkmate',
      finishedAt: `2026-12-${String(n).padStart(2, '0')}T10:00:00Z`,
    });
  const cells = (row: string) =>
    within(screen.getByRole('row', { name: new RegExp(row) })).getAllByRole('cell').map((c) => c.textContent);

  beforeEach(() => {
    server = fakeServer();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    server.stats = { online: { wins: 4, draws: 1, losses: 2 }, vsAi: { wins: 7, draws: 0, losses: 3 } };
    signIn(tokens('a'));
  });

  it('партии с сервера: счёт, следующая страница, разбор', async () => {
    server.list = (q) =>
      q.get('cursor') === 'next' ? { items: [ai(3)], nextCursor: null } : { items: [ai(9), ai(8)], nextCursor: 'next' };
    render(<ProfileScreen />);
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(rows()[0]).toHaveTextContent('ПобедаИИ · Профессор2 хода · без лимита');
    expect(cells('Онлайн')).toEqual(['4', '1', '2']);
    expect(cells('Против ИИ')).toEqual(['7', '0', '3']);
    expect(screen.queryByText('Создать аккаунт')).toBeNull();
    expect(screen.queryByText('Очистить историю')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(screen.queryByRole('button', { name: 'Показать ещё' })).toBeNull();

    fireEvent.click(rows()[2]!);
    expect(screen.getByTestId('review-progress')).toHaveTextContent('Запускаем движок…');
  });

  it('короткая партия: строка неактивна и объясняет почему, счёт её учитывает', async () => {
    seed(entry(5, { ucis: ['e2e4', 'e7e5'] }));
    server.intercept = (method) => (method === 'PUT' ? fail(503, 'network') : null);
    server.list = () => ({ items: [{ ...ai(4), pgn: '1. e4' }, ai(3)], nextCursor: null });
    render(<ProfileScreen />);
    await waitFor(() => expect(rows()).toHaveLength(3));
    const [local, short, full] = rows();
    for (const row of [local, short]) {
      expect(row).toBeDisabled();
      expect(row).toHaveTextContent('Партия короткая: точность и разбор есть со второго хода.');
    }
    expect(full).toBeEnabled();
    expect(full).not.toHaveTextContent('Партия короткая');
    expect(cells('Против ИИ')).toEqual(['7', '0', '4']);
  });

  it('фильтры уходят на сервер; пустой ответ объясняет, что делать', async () => {
    const asked: string[] = [];
    server.list = (q) => {
      asked.push(q.toString());
      return { items: q.has('result') ? [] : [ai(9)], nextCursor: null };
    };
    render(<ProfileScreen />);
    await waitFor(() => expect(rows()).toHaveLength(1));
    fireEvent.click(screen.getByRole('radio', { name: 'Онлайн' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Ничьи' }));
    expect(await screen.findByText('Таких партий нет')).toBeInTheDocument();
    expect(asked.at(-1)).toBe('mode=online&result=draw');
  });

  it('ошибка: партии из браузера видны, «Повторить» загружает остальное', async () => {
    seed(entry(5));
    server.intercept = () => fail(503, 'network');
    server.list = () => ({ items: [ai(9)], nextCursor: null });
    render(<ProfileScreen />);
    expect(await screen.findByText('Не удалось загрузить историю')).toBeInTheDocument();
    expect(rows()).toHaveLength(1);
    server.intercept = null;
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    await waitFor(() => expect(rows()).toHaveLength(2));
  });

  it('перенос: пока идёт — видно, потом партия не двоится и счёт сходится', async () => {
    seed(entry(5));
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const { fetch } = globalThis;
    vi.stubGlobal('fetch', async (u: string, i: RequestInit) => {
      if (i.method === 'PUT') await gate;
      return fetch(u, i);
    });
    server.list = () => ({
      items: server.saved.map((s) => ({ ...ai(5), id: s.id })),
      nextCursor: null,
    });
    render(<ProfileScreen />);
    expect(await screen.findByText(/Осталось: 1/)).toBeInTheDocument();
    server.stats = { ...server.stats, vsAi: { wins: 7, draws: 0, losses: 4 } };
    await act(async () => release());
    await waitFor(() => expect(rows()[0]).toHaveTextContent('Профессор'));
    expect(rows()).toHaveLength(1);
    expect(cells('Против ИИ')).toEqual(['7', '0', '4']);
    expect(localStorage.getItem('chess.history.v1')).toBeNull();
  });

  it('гость видит партии браузера и приглашение зарегистрироваться', () => {
    signIn(null);
    seed(entry(5), entry(4, { owner: 'someone' }));
    render(<ProfileScreen />);
    expect(rows()).toHaveLength(1);
    expect(cells('Против ИИ')).toEqual(['0', '0', '1']);
    expect(screen.getByRole('button', { name: 'Создать аккаунт' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Победы' }));
    expect(screen.getByText('Таких партий нет')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Любой итог' }));
    fireEvent.click(screen.getByRole('button', { name: 'Очистить историю' }));
    expect(screen.getByText('Сыгранных партий пока нет')).toBeInTheDocument();
  });
});
