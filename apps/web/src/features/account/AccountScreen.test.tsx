import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFriends } from '@/features/friends/friendStore';
import { player, state } from '@/features/friends/testing';
import { readHistory } from '@/features/history/historyStore';
import { entry, seed, signIn, tokens } from '@/features/history/testing';
import { api, ApiRequestError, getSession } from '@/features/online/api';
import { useOnlineStore } from '@/features/online/onlineStore';
import { AccountScreen } from './AccountScreen';
import { useAccountDialog } from './accountDialog';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/components/board/GameBoard', () => ({ GameBoard: () => null }));

const radio = (group: string, name: string) => {
  const g = screen.getByRole('radiogroup', { name: group });
  return [...g.querySelectorAll('label')].find((l) => l.textContent === name)!.querySelector('input')!;
};
const HISTORY = 'Кто видит мои партии и счёт';
const REQUESTS = 'Кто может звать меня в друзья';

beforeEach(() => {
  localStorage.clear();
  // Что не подменено ниже, в сеть не уходит: рядом может быть запущен настоящий сервер.
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));
  signIn(tokens('me'));
  vi.spyOn(api, 'privacy').mockResolvedValue({ history: 'friends', friendRequests: 'all' });
  useFriends.setState({ playerId: 'me', status: 'ready', data: state(), notices: [], openGame: null });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useOnlineStore.setState({ phase: 'loading' });
  useAccountDialog.getState().close();
});

describe('приватность', () => {
  it('показывает настройки сервера и сохраняет выбор сразу', async () => {
    const save = vi.spyOn(api, 'updatePrivacy').mockResolvedValue({ history: 'nobody', friendRequests: 'all' });
    render(<AccountScreen />);
    await waitFor(() => expect(radio(HISTORY, 'Друзья').checked).toBe(true));
    expect(radio(REQUESTS, 'Все').checked).toBe(true);
    fireEvent.click(radio(HISTORY, 'Никто'));
    expect(radio(HISTORY, 'Никто').checked).toBe(true);
    await screen.findByText('Сохранено');
    expect(save).toHaveBeenCalledWith({ history: 'nobody' });
  });

  it('не сохранилось: прежний выбор и причина', async () => {
    vi.spyOn(api, 'updatePrivacy').mockRejectedValue(new TypeError('offline'));
    render(<AccountScreen />);
    await waitFor(() => expect(radio(REQUESTS, 'Все').checked).toBe(true));
    fireEvent.click(radio(REQUESTS, 'Никто'));
    await screen.findByText(/Сервер недоступен/);
    expect(radio(REQUESTS, 'Все').checked).toBe(true);
  });

  it('не загрузилось: можно повторить', async () => {
    vi.mocked(api.privacy).mockRejectedValueOnce(new TypeError('offline'));
    render(<AccountScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Повторить' }));
    await waitFor(() => expect(radio(HISTORY, 'Друзья').checked).toBe(true));
  });
});

it('заблокированного можно вернуть', async () => {
  useFriends.setState({ data: state({ blocked: [player('bob')] }) });
  const act = vi.spyOn(api, 'friendAction').mockResolvedValue(state());
  render(<AccountScreen />);
  fireEvent.click(screen.getByRole('button', { name: 'Разблокировать: BOB' }));
  await screen.findByText(/Никого\. Заблокировать/);
  expect(act).toHaveBeenCalledWith('bob', 'unblock');
});

describe('удаление аккаунта', () => {
  const confirm = () => screen.getByRole('button', { name: 'Удалить навсегда' }) as HTMLButtonElement;
  const type = (v: string) => fireEvent.change(screen.getByLabelText(/введите своё имя/), { target: { value: v } });

  it('нужно ввести своё имя; потом игрок — гость, а следы аккаунта стёрты', async () => {
    seed(entry(1, { owner: 'me' }), entry(2, { owner: 'other' }));
    const del = vi.spyOn(api, 'deleteMe').mockResolvedValue(null);
    render(<AccountScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Удалить…' }));
    expect(confirm().disabled).toBe(true);
    type('player_other');
    expect(confirm().disabled).toBe(true);
    expect(del).not.toHaveBeenCalled();
    type(' @Player_me ');
    fireEvent.click(confirm());
    await screen.findByText('Аккаунт удалён');
    expect(del).toHaveBeenCalledOnce();
    expect(getSession().status).toBe('none');
    expect(readHistory().map((e) => e.id)).toEqual([entry(2).id]);
  });

  it('ошибка: аккаунт и сессия на месте', async () => {
    vi.spyOn(api, 'deleteMe').mockRejectedValue(new ApiRequestError(500, 'internal_error', ''));
    render(<AccountScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Удалить…' }));
    type('player_me');
    fireEvent.click(confirm());
    await screen.findByText('Аккаунт не удалён');
    expect(getSession().status).toBe('account');
  });

  it('во время онлайн-партии закрыто', () => {
    useOnlineStore.setState({ phase: 'playing' });
    render(<AccountScreen />);
    expect((screen.getByRole('button', { name: 'Удалить…' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

it('гостя зовём зарегистрироваться, приватность не запрашиваем', () => {
  signIn(tokens('g', true));
  render(<AccountScreen />);
  expect(api.privacy).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Создать аккаунт' }));
  expect(useAccountDialog.getState()).toMatchObject({ view: 'auth', mode: 'register' });
});
