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
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить фильтры' }));
    expect(rows()).toHaveLength(1);
    expect(screen.getByRole('radio', { name: 'Все' })).toHaveFocus();
  });

  /** Меню «Ещё» → «Очистить историю» → окно. */
  const askClear = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Ещё действия с историей' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Очистить историю' }));
    return screen.getByRole('alertdialog');
  };
  const stored = () => localStorage.getItem('chess.history.v1');
  const last = () => screen.getByTestId('last-game');

  it('последняя партия: соперник, итог, дата и разбор; фильтр её не меняет', async () => {
    server.list = (q) => ({ items: q.get('result') === 'loss' ? [ai(3)] : q.has('result') ? [] : [ai(9), ai(3)], nextCursor: null });
    render(<ProfileScreen />);
    await waitFor(() => expect(last()).toHaveTextContent('ИИ · Профессор'));
    expect(last()).toHaveTextContent('Победа');
    expect(last()).toHaveTextContent(/9 дек\..*, \d\d:00/);
    for (const [name, count] of [['Поражения', 1], ['Победы', 0]] as const) {
      fireEvent.click(screen.getByRole('radio', { name }));
      await waitFor(() => expect(screen.queryAllByRole('button', { name: /›|дек\./ })).toHaveLength(count));
      expect(last()).toHaveTextContent('9 дек.');
    }
    fireEvent.click(within(last()).getByRole('button', { name: 'Разобрать партию' }));
    expect(screen.getByTestId('review-progress')).toBeInTheDocument();
  });

  it('фильтр выбрали раньше ответа: последняя партия всё равно из всех', async () => {
    server.list = (q) => ({ items: q.has('result') ? [ai(3)] : [ai(9)], nextCursor: null });
    render(<ProfileScreen />);
    fireEvent.click(screen.getByRole('radio', { name: 'Победы' }));
    await waitFor(() => expect(rows()[0]).toHaveTextContent('3 дек.'));
    expect(last()).toHaveTextContent('9 дек.');
  });

  it('последняя партия короткая: вместо кнопки причина', async () => {
    server.list = () => ({ items: [{ ...ai(9), pgn: '1. e4' }, ai(3)], nextCursor: null });
    render(<ProfileScreen />);
    await waitFor(() => expect(last()).toHaveTextContent('Партия короткая: точность и разбор есть со второго хода.'));
    expect(within(last()).queryByRole('button')).toBeNull();
  });

  it('сервер молчит: последней партией не называем ту, что случайно осталась в браузере', async () => {
    seed(entry(5));
    server.intercept = () => fail(503, 'network');
    render(<ProfileScreen />);
    await screen.findByText('Не удалось загрузить историю');
    expect(screen.queryByText('Последняя партия')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Сбросить фильтры' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Сыграть с ИИ' })).toBeNull();
  });

  it('партий нет: предлагаем сыграть, очищать нечего', async () => {
    render(<ProfileScreen />);
    expect(await screen.findByText('Сыгранных партий пока нет')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Сыграть с ИИ' })).toHaveAttribute('href', '/ai');
    expect(screen.queryByText('Последняя партия')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ещё действия с историей' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Сбросить фильтры' })).toBeNull();
  });

  it('старая запись без новых полей и с непонятной датой читается', () => {
    signIn(null);
    seed(entry(5, { id: 'старая', playedAt: '' }));
    render(<ProfileScreen />);
    expect(rows()[0]).toHaveTextContent('ПоражениеИИ · Хитрец2 хода · 3+2›');
    expect(last()).toHaveTextContent('ИИ · Хитрец');
    expect(last()).not.toHaveTextContent('Invalid');
  });

  it('возврат из разбора: фильтр и место прежние, и кнопкой, и «Назад» браузера', async () => {
    signIn(null);
    seed(entry(5), entry(4, { result: '1-0' }), entry(3, { result: '1-0' }));
    render(<ProfileScreen />);
    fireEvent.click(screen.getByRole('radio', { name: 'Победы' }));
    for (const back of [() => fireEvent.click(screen.getByRole('button', { name: 'К истории партий' })), () => window.history.back()]) {
      const body = document.querySelector('.panel-body')!;
      body.scrollTop = 120;
      rows()[1]!.focus();
      fireEvent.click(rows()[1]!);
      expect(screen.queryByTestId('history-list')).toBeNull();
      back();
      await waitFor(() => expect(rows()).toHaveLength(2));
      expect(document.querySelector('.panel-body')!.scrollTop).toBe(120);
      expect(screen.getByRole('radio', { name: 'Победы' })).toBeChecked();
      expect(rows()[1]).toHaveFocus();
    }
  });

  it('гость: отмена очистки ничего не меняет, подтверждение стирает только партии гостя', () => {
    signIn(null);
    seed(entry(5), entry(4, { mode: 'online' }), entry(3, { owner: 'someone' }));
    const before = stored();
    render(<ProfileScreen />);
    const dialog = askClear();
    expect(dialog).toHaveTextContent('Удалится: 2 партии и счёт в этом браузере.');
    expect(dialog).toHaveTextContent('Останется: мозги, монстры и награды, а онлайн-партии — на сервере и у соперников.');
    expect(within(dialog).getByRole('button', { name: 'Отмена' })).toHaveFocus();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));
    expect(stored()).toBe(before);
    fireEvent.keyDown(askClear(), { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(stored()).toBe(before);
    expect(rows()).toHaveLength(2);

    fireEvent.click(within(askClear()).getByRole('button', { name: 'Очистить' }));
    expect(screen.getByText('Сыгранных партий пока нет')).toBeInTheDocument();
    expect(JSON.parse(stored()!).map((e: { owner?: string }) => e.owner)).toEqual(['someone']);
  });

  it('аккаунт: стираются только отклонённые сервером партии, на сервер ничего не уходит', async () => {
    seed(entry(5, { owner: 'a', rejected: true }), entry(4, { owner: 'a' }), entry(3, { owner: 'someone', rejected: true }));
    server.intercept = (method) => (method === 'PUT' ? fail(503, 'network') : null);
    server.list = () => ({ items: [ai(9)], nextCursor: null });
    render(<ProfileScreen />);
    await waitFor(() => expect(rows()).toHaveLength(3));
    const before = stored();
    const calls = server.calls.length;
    const dialog = askClear();
    expect(dialog).toHaveTextContent('Удалится: 1 партия с пометкой «Только в этом браузере».');
    expect(dialog).toHaveTextContent('Останется: партии и счёт аккаунта, а также партии, которые ждут отправки.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Отмена' }));
    expect(stored()).toBe(before);
    expect(server.calls).toHaveLength(calls);

    fireEvent.click(within(askClear()).getByRole('button', { name: 'Очистить' }));
    expect(rows()).toHaveLength(2);
    expect(JSON.parse(stored()!).map((e: { id: string }) => e.id)).toEqual([entry(4).id, entry(3).id]);
    expect(server.calls.some((c) => c.startsWith('DELETE'))).toBe(false);
  });

  it('аккаунт без лишних записей: окно объясняет, где история, и ничего не стирает', async () => {
    server.list = () => ({ items: [ai(9)], nextCursor: null });
    render(<ProfileScreen />);
    await waitFor(() => expect(rows()).toHaveLength(1));
    const dialog = askClear();
    expect(dialog).toHaveTextContent('История хранится в аккаунте');
    expect(within(dialog).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual(['Закрыть', 'Понятно']);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Понятно' }));
    expect(rows()).toHaveLength(1);
  });
});
