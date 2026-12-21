import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAccountDialog } from '@/features/account/accountDialog';
import { signIn, tokens } from '@/features/history/testing';
import { api, ApiRequestError } from '@/features/online/api';
import { useOnlineStore } from '@/features/online/onlineStore';
import { AddOpponent } from '@/components/friends/AddOpponent';
import { FriendNotices } from '@/components/friends/FriendNotices';
import { FriendsScreen } from './FriendsScreen';
import { PlayerScreen } from './PlayerScreen';
import { useFriends } from './friendStore';
import { challenge, friend, player, state } from './testing';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/components/board/GameBoard', () => ({ GameBoard: () => null }));

const load = (data = state()) => useFriends.setState({ playerId: 'me', status: 'ready', data, notices: [], openGame: null });

beforeEach(() => {
  localStorage.clear();
  // Что не подменено ниже, в сеть не уходит: рядом может быть запущен настоящий сервер.
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));
  signIn(tokens('me'));
  vi.spyOn(api, 'updateMe').mockResolvedValue(tokens('me').profile);
  vi.spyOn(api, 'listGames').mockResolvedValue({ items: [], nextCursor: null });
  load();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useOnlineStore.setState({ phase: 'loading' });
  useAccountDialog.getState().close();
});

describe('экран друзей', () => {
  it('друзья со статусом, заявки и счётчик в шапке', () => {
    load(state({
      friends: [friend('ann'), friend('bob', false)],
      incoming: [{ player: player('kim'), createdAt: '' }],
      outgoing: [{ player: player('lee'), createdAt: '' }],
    }));
    render(<FriendsScreen />);
    expect(screen.getByText('Мои друзья: 2')).toBeTruthy();
    const rows = screen.getAllByTestId('player-row').map((r) => r.textContent);
    expect(rows[0]).toContain('KIM');
    expect(rows[1]).toMatch(/ANN.*в сети.*Сыграть/);
    expect(rows[2]).toContain('не в сети');
    expect(rows[3]).toMatch(/LEE.*Отозвать/);
    expect(screen.getByRole('link', { name: 'Друзья, новых заявок: 1' })).toBeTruthy();
  });

  it('заявка принимается; ошибка видна у строки', async () => {
    load(state({ incoming: [{ player: player('kim'), createdAt: '' }] }));
    const act = vi.spyOn(api, 'friendAction').mockRejectedValueOnce(new ApiRequestError(409, 'friend_limit', ''));
    vi.spyOn(api, 'friends').mockResolvedValue(useFriends.getState().data);
    render(<FriendsScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Принять заявку: KIM' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Слишком много друзей');
    act.mockResolvedValueOnce(state({ friends: [friend('kim')] }));
    fireEvent.click(screen.getByRole('button', { name: 'Принять заявку: KIM' }));
    await screen.findByRole('button', { name: 'Сыграть: KIM' });
    expect(act).toHaveBeenLastCalledWith('kim', 'accept');
  });

  it('поиск: подсказки, результаты и пусто', async () => {
    const find = vi.spyOn(api, 'searchPlayers').mockResolvedValue([{ player: player('zed'), relation: 'none' }]);
    render(<FriendsScreen />);
    const field = screen.getByLabelText('Найти игрока');
    fireEvent.change(field, { target: { value: 'ab' } });
    expect(screen.getByText('Введите хотя бы 3 символа.')).toBeTruthy();
    fireEvent.change(field, { target: { value: 'Вася' } });
    expect(screen.getByText(/Только латинские/)).toBeTruthy();
    expect(find).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: '@user_z' } });
    await screen.findByRole('button', { name: 'Добавить в друзья: ZED' });
    expect(find).toHaveBeenCalledWith('user_z');
    find.mockResolvedValue([]);
    fireEvent.change(field, { target: { value: 'nobody' } });
    await screen.findByText('Никого не нашли');
  });

  it('вызов: цвет и время, после отправки — снова список', async () => {
    load(state({ friends: [friend('ann')] }));
    const send = vi.spyOn(api, 'challenge').mockResolvedValue(challenge('c1', 'me', 'ann'));
    render(<FriendsScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Сыграть: ANN' }));
    fireEvent.click(screen.getByLabelText('Чёрные'));
    fireEvent.click(screen.getByLabelText('3+2'));
    fireEvent.click(screen.getByRole('button', { name: 'Вызвать' }));
    expect(await screen.findByTestId('challenge-out')).toBeTruthy();
    expect(send).toHaveBeenCalledWith({ playerId: 'ann', color: 'b', timeControl: { initialSec: 180, incrementSec: 2 } });
    expect((screen.getByRole('button', { name: 'Ждём ответа: ANN' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('гостю предлагаем аккаунт', () => {
    signIn(tokens('g', true));
    render(<FriendsScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Создать аккаунт' }));
    expect(useAccountDialog.getState()).toMatchObject({ view: 'auth', mode: 'register' });
  });
});

describe('уведомления', () => {
  it('входящий вызов: мой цвет обратный; во время партии принять нельзя', () => {
    load(state({ challenges: [challenge('c2', 'bob', 'me', { color: 'w' })] }));
    render(<FriendNotices />);
    const card = within(screen.getByTestId('challenge-in'));
    expect(card.getByText(/3\+2, вы играете чёрными/)).toBeTruthy();
    expect((card.getByRole('button', { name: 'Принять' }) as HTMLButtonElement).disabled).toBe(false);
    cleanup();
    useOnlineStore.setState({ phase: 'playing' });
    render(<FriendNotices />);
    expect((screen.getByRole('button', { name: 'Принять' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Отклонить' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('итог вызова: ссылка на партию и закрытие', () => {
    load();
    useFriends.setState({ notices: [{ id: 'c1', name: 'BOB', kind: 'accepted', gameId: 'c1' }] });
    render(<FriendNotices />);
    expect(screen.getByRole('link', { name: 'Открыть партию' }).getAttribute('href')).toBe('/play/c1');
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть уведомление' }));
    expect(screen.queryByTestId('challenge-closed')).toBeNull();
  });
});

describe('соперник после партии', () => {
  it('добавить, уже отправлено, гостя добавить нельзя', async () => {
    vi.spyOn(api, 'friendAction').mockResolvedValue(state({ outgoing: [{ player: player('bob'), createdAt: '' }] }));
    const { rerender, container } = render(<AddOpponent player={player('bob')} />);
    fireEvent.click(screen.getByRole('button', { name: 'Добавить в друзья' }));
    await screen.findByText(/Заявка отправлена/);
    rerender(<AddOpponent player={player('g', { isGuest: true })} />);
    expect(container.textContent).toBe('');
  });
});

describe('чужой профиль', () => {
  it('скрытая история; после заявки кнопка меняется', async () => {
    vi.spyOn(api, 'player').mockResolvedValue({ player: player('bob'), relation: 'none', requestsOpen: true, stats: null });
    vi.spyOn(api, 'friendAction').mockResolvedValue(state({ outgoing: [{ player: player('bob'), createdAt: '' }] }));
    render(<PlayerScreen playerId="bob" />);
    await screen.findByText('История скрыта');
    fireEvent.click(screen.getByRole('button', { name: 'Добавить в друзья: BOB' }));
    await screen.findByRole('button', { name: 'Отозвать заявку: BOB' });
  });

  it('друг: счёт и партии этого игрока', async () => {
    load(state({ friends: [friend('bob')] }));
    const line = { wins: 3, draws: 0, losses: 1 };
    vi.spyOn(api, 'player').mockResolvedValue({
      player: player('bob'), relation: 'friend', requestsOpen: true, stats: { online: line, vsAi: line },
    });
    const games = vi.spyOn(api, 'playerGames').mockResolvedValue({ items: [], nextCursor: null });
    render(<PlayerScreen playerId="bob" />);
    await screen.findByText('Сыгранных партий пока нет');
    expect(games).toHaveBeenCalledWith('bob', { mode: undefined, result: undefined });
    fireEvent.click(screen.getByRole('button', { name: 'Сыграть: BOB' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Вызвать' })).toBeTruthy());
  });

  it('нет такого игрока', async () => {
    vi.spyOn(api, 'player').mockRejectedValue(new ApiRequestError(404, 'not_found', ''));
    render(<PlayerScreen playerId="x" />);
    await screen.findByText('Игрока нет');
  });
});
