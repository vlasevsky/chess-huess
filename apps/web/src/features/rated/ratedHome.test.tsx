import { act, fireEvent, render, screen } from '@testing-library/react';
import type { PlayerEvent, Profile } from '@chess/contract';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/board/GameBoard', () => ({ GameBoard: () => <div /> }));
const nav = vi.hoisted(() => ({ path: '/' }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => nav.path }));
const session = vi.hoisted(() => ({ value: { status: 'none', profile: null } as unknown }));
vi.mock('@/features/account/useSession', () => ({ useSession: () => session.value }));
const api = vi.hoisted(() => ({ config: vi.fn(), startSearch: vi.fn(), cancelSearch: vi.fn(), search: vi.fn(), fetchMe: vi.fn() }));
vi.mock('@/features/online/api', async (original) => ({ ...(await original<object>()), api }));

import HomePage from '@/app/page';
import { FriendNotices } from '@/components/friends/FriendNotices';
import { useAccountDialog } from '@/features/account/accountDialog';
import { DEFAULT_HOME, useHome } from '@/features/home/homeStore';
import { startRated, useRated } from './ratedStore';

const me = { id: 'me', displayName: 'Я', avatar: 1, rating: 1247, ratingProvisional: true, isGuest: false } as Profile;
const RULE = { start: 100, step: 25, everyMs: 5_000, max: 300 };
const open = async () => {
  render(<HomePage />);
  await act(async () => {});
};
const button = (name: string) => screen.getByRole('button', { name });

beforeEach(() => {
  localStorage.clear();
  for (const f of Object.values(api)) f.mockReset();
  nav.path = '/';
  session.value = { status: 'account', profile: me };
  api.config.mockResolvedValue({ rated: true, searchWindow: RULE });
  api.fetchMe.mockResolvedValue(me);
  api.startSearch.mockResolvedValue({
    search: { timeControl: { initialSec: 180, incrementSec: 2 }, startedAt: new Date(Date.now() - 12_000).toISOString() },
    gameId: null,
  });
  useHome.setState(DEFAULT_HOME);
  useAccountDialog.getState().close();
  useRated.setState({ enabled: false, searchWindow: null });
  startRated('me');
});

describe('Рейтинговая игра на главной', () => {
  it('режим выключен — карточки нет, даже если её выбирали раньше', async () => {
    api.config.mockResolvedValue({ rated: false });
    useHome.setState({ mode: 'rated' });
    await open();
    expect(screen.queryByRole('radio', { name: 'Рейтинговая игра' })).toBeNull();
    expect(screen.getByRole('radio', { name: 'Против ИИ' })).toHaveAttribute('aria-checked', 'true');
  });

  it('карточка первая, по умолчанию прежний режим; три времени, свой рейтинг, поиск и отмена', async () => {
    await open();
    const modes = screen.getAllByRole('radio', { name: /Рейтинговая|Против ИИ|С другом/ });
    expect(modes[0]).toHaveAccessibleName('Рейтинговая игра');
    expect(modes[0]).toHaveAttribute('aria-checked', 'false');
    expect(modes[0]).toHaveAccessibleDescription('Ваш рейтинг: 1247'); // видно и до выбора режима
    fireEvent.click(modes[0]!);
    expect(screen.getByRole('radio', { name: '5+0' })).toBeChecked();
    expect(screen.queryByRole('radio', { name: '1+1' })).toBeNull();

    fireEvent.click(screen.getByRole('radio', { name: '3+2' }));
    await act(async () => fireEvent.click(button('Найти соперника')));
    expect(api.startSearch).toHaveBeenCalledWith({ initialSec: 180, incrementSec: 2 });
    const search = screen.getByTestId('search');
    expect(screen.getByText('Рейтинговая игра · 3+2')).toBeInTheDocument();
    expect(search).toHaveTextContent(/1247(?!\?)/);
    expect(search).toHaveTextContent('Ищем соперника 1100–1400'); // 12 с: окно выросло со 100 до 150
    expect(screen.getByTestId('search-time')).toHaveTextContent('0:12');
    expect(search).toHaveTextContent('Если никого нет, сыграете с ИИ-игроком клуба.');
    expect(screen.queryByTestId('search-notice')).toBeNull();

    api.cancelSearch.mockResolvedValue({ search: null, gameId: null });
    await act(async () => fireEvent.click(button('Отменить поиск')));
    expect(button('Найти соперника')).toBeEnabled();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('во время обрыва вместо диапазона — сообщение о связи, рейтинг и время остаются', async () => {
    await act(() => useRated.getState().start({ initialSec: 180, incrementSec: 2 }));
    await open();
    act(() => useRated.setState({ offline: true }));
    const search = screen.getByTestId('search');
    expect(search).toHaveTextContent('Соединение потеряно, переподключаемся…');
    expect(search).not.toHaveTextContent('Ищем соперника');
    expect(search).toHaveTextContent(/1247(?!\?)/);
    expect(screen.getByTestId('search-time')).toHaveTextContent('0:12');
  });

  it('диапазон — по правилу сервера; новое правило видно, когда связь вернулась', async () => {
    api.config.mockResolvedValue({ rated: true, searchWindow: { start: 50, step: 10, everyMs: 4_000, max: 70 } });
    await act(() => useRated.getState().start({ initialSec: 180, incrementSec: 2 }));
    await open();
    expect(screen.getByTestId('search')).toHaveTextContent('Ищем соперника 1180–1320'); // 12 с: потолок ±70
    api.config.mockResolvedValue({ rated: true, searchWindow: { start: 200, step: 0, everyMs: 4_000, max: 200 } });
    await act(async () => useRated.setState({ offline: true }));
    await act(async () => useRated.setState({ offline: false }));
    expect(screen.getByTestId('search')).toHaveTextContent('Ищем соперника 1050–1450');
  });

  it('сервер не отдал правило — поиск без чисел; сервер снял поиск — диапазона нет', async () => {
    api.config.mockResolvedValue({ rated: true });
    useHome.setState({ mode: 'rated' });
    await act(() => useRated.getState().start({ initialSec: 180, incrementSec: 2 }));
    await open();
    const search = screen.getByTestId('search');
    expect(search).toHaveTextContent('Ищем соперника вашего уровня');
    expect(search).not.toHaveTextContent('–');
    expect(screen.getByTestId('search-time')).toHaveTextContent('0:12');
    expect(button('Отменить поиск')).toBeEnabled();

    api.search.mockResolvedValue({ search: null, gameId: null });
    await act(async () => useRated.getState().handleEvent({ type: 'search_changed' } as PlayerEvent));
    expect(screen.queryByTestId('search')).toBeNull();
    expect(screen.queryByText(/Ищем соперника/)).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent('Поиск прервался');
  });

  it('гость видит режим первым с подписью «Нужен аккаунт», по умолчанию «Против ИИ»; поиск не начинается', async () => {
    session.value = { status: 'none', profile: null };
    await open();
    const modes = screen.getAllByRole('radio', { name: /Рейтинговая|Против ИИ|С другом/ });
    expect(modes.map((m) => m.getAttribute('aria-label'))).toEqual(['Рейтинговая игра', 'Против ИИ', 'С другом по ссылке']);
    expect(modes[0]).toHaveAccessibleDescription('Нужен аккаунт');
    expect(modes[1]).toHaveAttribute('aria-checked', 'true');
    expect(button('Начать партию')).toBeEnabled();

    fireEvent.click(modes[0]!);
    expect(screen.getByTestId('need-account')).toHaveTextContent('Нужен аккаунтВ нём хранится рейтинг, ваши партии сохранятся.');
    expect(screen.queryByRole('radio', { name: '5+0' })).toBeNull();
    fireEvent.click(button('Создать аккаунт'));
    expect(useAccountDialog.getState()).toMatchObject({ view: 'auth', mode: 'register' });
    fireEvent.click(button('Войти в аккаунт'));
    expect(useAccountDialog.getState()).toMatchObject({ view: 'auth', mode: 'login' });
    expect(api.startSearch).not.toHaveBeenCalled();
  });

  it('сервер не ответил при первом заходе — спрашиваем снова, место карточки занято, она появляется без перезагрузки', async () => {
    vi.useFakeTimers();
    try {
      session.value = { status: 'none', profile: null };
      api.config.mockRejectedValueOnce(new Error('сеть'));
      await open();
      expect(screen.getByTestId('rated-pending')).toBeDisabled();
      expect(screen.getByTestId('rated-pending')).toHaveTextContent('Сервер не отвечает');
      await act(() => vi.advanceTimersByTimeAsync(2_000));
      expect(screen.getByRole('radio', { name: 'Рейтинговая игра' })).toBeEnabled();
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      expect(api.config).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('поиск не начался и поиск прервался — плашка и кнопка', async () => {
    useHome.setState({ mode: 'rated' });
    api.startSearch.mockRejectedValueOnce(new Error('сеть'));
    await open();
    await act(async () => fireEvent.click(button('Найти соперника')));
    expect(screen.getByRole('alert')).toHaveTextContent('Не удалось начать поиск');
    expect(button('Повторить')).toBeEnabled();
    act(() => useRated.setState({ error: null, interrupted: true }));
    expect(screen.getByRole('alert')).toHaveTextContent('Поиск прервался');
  });

  it('на других экранах поиск и найденная партия видны в полосе уведомлений', async () => {
    nav.path = '/friends';
    await act(() => useRated.getState().start({ initialSec: 180, incrementSec: 2 }));
    render(<FriendNotices />);
    expect(screen.getByTestId('search-notice')).toHaveTextContent('Идёт поиск 0:12');
    act(() => useRated.setState({ search: null, gameId: 'g1' }));
    expect(screen.getByRole('link', { name: 'Открыть партию' })).toHaveAttribute('href', '/play/g1');
  });
});
