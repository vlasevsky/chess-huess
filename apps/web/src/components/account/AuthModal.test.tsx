import type { AuthTokens, Profile } from '@chess/contract';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAccountDialog } from '@/features/account/accountDialog';
import { __resetAuth, api, ApiRequestError, authApi, getSession } from '@/features/online/api';
import { useOnlineStore } from '@/features/online/onlineStore';
import { useProfile } from '@/features/profile/profileStore';
import { GuestBadge } from '@/components/profile/GuestBadge';
import { AccountDialogs } from './AccountDialogs';

const account: Profile = {
  id: 'a1',
  username: 'night_owl',
  isGuest: false,
  email: 'owl@example.com',
  hasPassword: true,
  hasGoogle: false,
  displayName: 'Сова',
  avatar: 3,
  avatarUrl: null,
  rating: 1200,
  createdAt: '',
};
const tokens = (p: Profile): AuthTokens => ({ accessToken: 'a', refreshToken: 'r', profile: p });
/** Вход «на сервере»: запоминаем токены так же, как это делает настоящий клиент. */
const store = (p: Profile) => {
  localStorage.setItem('chess.auth', JSON.stringify(tokens(p)));
  localStorage.removeItem('chess.auth.expired');
  window.dispatchEvent(new StorageEvent('storage', { key: 'chess.auth' }));
  return tokens(p);
};
/** Как на экране: плашка в шапке, окна рядом (AppShell). */
const renderBadge = () =>
  render(
    <>
      <GuestBadge />
      <AccountDialogs />
    </>,
  );
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
/** Как браузер: Enter отправляет форму, если его не перехватили и кнопка отправки доступна. */
const enter = (label: string) => {
  const input = screen.getByLabelText<HTMLInputElement>(label);
  const send = input.form!.querySelector<HTMLButtonElement>('[type="submit"]')!;
  if (fireEvent.keyDown(input, { key: 'Enter' }) && !send.disabled) fireEvent.submit(input.form!);
};
const press = (name: string) => fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name }));

describe('вход и аккаунт', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    __resetAuth();
    useAccountDialog.setState({ view: null, welcome: false, draft: { email: '', username: '' } });
    useOnlineStore.setState({ phase: 'loading', gameId: null });
    useProfile.getState().setProfile({ displayName: 'Плут', avatar: 2 });
    vi.spyOn(api, 'fetchMe').mockResolvedValue(account);
  });

  it('ник гостя не затирается ником по умолчанию с сервера', async () => {
    let server: Profile = { ...account, id: 'fresh', displayName: 'Игрок #100', avatar: 1 };
    vi.spyOn(api, 'fetchMe').mockImplementation(async () => server);
    vi.spyOn(api, 'updateMe').mockImplementation(async (req) => {
      await new Promise((r) => setTimeout(r, 20));
      return (server = { ...server, ...req });
    });
    vi.spyOn(authApi, 'register').mockImplementation(async () => {
      const t = store(server);
      await new Promise((r) => setTimeout(r, 20)); // смена сессии уже запустила синхронизацию
      return t;
    });
    useAccountDialog.getState().openAuth('register');
    renderBadge();
    type('Почта', 'owl@example.com');
    type('Пароль', 'secret123');
    type('Имя для друзей', 'night_owl');
    press('Создать аккаунт');
    expect(await screen.findByText(/Аккаунт создан/)).toBeInTheDocument();
    expect(screen.getByLabelText('Ник')).toHaveValue('Плут');
    expect(server.displayName).toBe('Плут');
  });

  it('регистрация: проверяет поля, переносит ник гостя и открывает профиль', async () => {
    const reg = vi.spyOn(authApi, 'register').mockImplementation(async () => store({ ...account, displayName: 'Игрок #100' }));
    const update = vi.spyOn(api, 'updateMe').mockResolvedValue(account);
    renderBadge();
    fireEvent.click(screen.getByRole('button', { name: /Профиль/ }));
    press('Создать аккаунт');

    type('Почта', 'owl');
    type('Пароль', '123');
    type('Имя для друзей', 'сова');
    press('Создать аккаунт');
    expect(reg).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Почта')).toHaveFocus();
    expect(screen.getByText('Проверьте адрес почты')).toBeInTheDocument();
    expect(screen.getByText('Не короче 8 символов')).toBeInTheDocument();

    type('Почта', ' owl@example.com ');
    type('Пароль', 'secret123');
    type('Имя для друзей', 'night_owl');
    press('Создать аккаунт');
    expect(await screen.findByText(/Аккаунт создан/)).toBeInTheDocument();
    expect(reg).toHaveBeenCalledWith({ email: 'owl@example.com', password: 'secret123', username: 'night_owl' });
    expect(update).toHaveBeenCalledWith({ displayName: 'Плут', avatar: 2 });
    expect(screen.getByLabelText('Имя для друзей')).toHaveValue('night_owl');
  });

  it('занятое имя показывает ошибку у поля', async () => {
    vi.spyOn(authApi, 'register').mockRejectedValue(new ApiRequestError(409, 'username_taken', ''));
    useAccountDialog.getState().openAuth('register');
    renderBadge();
    type('Почта', 'owl@example.com');
    type('Пароль', 'secret123');
    type('Имя для друзей', 'night_owl');
    press('Создать аккаунт');
    await waitFor(() => expect(screen.getByLabelText('Имя для друзей')).toHaveAccessibleDescription('Это имя уже занято.'));
    expect(screen.getByLabelText('Имя для друзей')).toHaveFocus();
  });

  it('Enter ведёт к следующему пустому полю, а с заполненными отправляет форму один раз', async () => {
    let answer = () => {};
    const reg = vi.spyOn(authApi, 'register').mockImplementation(() => new Promise((ok) => {
      answer = () => ok(store(account));
    }));
    useAccountDialog.getState().openAuth('register');
    renderBadge();
    const [mail, pass, name] = ['Почта', 'Пароль', 'Имя для друзей'].map((l) => screen.getByLabelText(l));
    expect(mail).toHaveAttribute('enterkeyhint', 'next');
    expect(name).toHaveAttribute('enterkeyhint', 'go');
    type('Почта', 'owl@example.com');
    enter('Почта');
    expect(pass).toHaveFocus();
    type('Пароль', 'secret123');
    enter('Пароль');
    expect(name).toHaveFocus();
    expect(pass).toHaveAttribute('enterkeyhint', 'next');
    expect(reg).not.toHaveBeenCalled();
    type('Имя для друзей', 'night_owl');
    for (let i = 0; i < 3; i++) enter('Имя для друзей');
    expect(pass).toHaveAttribute('enterkeyhint', 'go');
    await waitFor(() => expect(reg).toHaveBeenCalled());
    answer();
    expect(await screen.findByText(/Аккаунт создан/)).toBeInTheDocument();
    expect(reg).toHaveBeenCalledTimes(1);
  });

  it('автозаполнение обоих полей и Enter в почте — сразу вход', async () => {
    const login = vi.spyOn(authApi, 'login').mockImplementation(async () => store(account));
    useAccountDialog.getState().openAuth();
    renderBadge();
    type('Почта', 'owl@example.com');
    type('Пароль', 'secret123');
    enter('Почта');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(login).toHaveBeenCalledExactlyOnceWith({ email: 'owl@example.com', password: 'secret123' });
  });

  it('закрытое и открытое снова окно помнит почту и имя, но не пароль; после входа — ничего', async () => {
    vi.spyOn(authApi, 'login').mockImplementation(async () => store(account));
    act(() => useAccountDialog.getState().openAuth('register'));
    renderBadge();
    type('Почта', 'owl@example.com');
    type('Пароль', 'secret123');
    type('Имя для друзей', 'night_owl');
    press('Закрыть');
    act(() => useAccountDialog.getState().openAuth('register'));
    expect(screen.getByLabelText('Почта')).toHaveValue('owl@example.com');
    expect(screen.getByLabelText('Имя для друзей')).toHaveValue('night_owl');
    expect(screen.getByLabelText('Пароль')).toHaveValue('');
    press('Войти');
    type('Пароль', 'secret123');
    press('Войти');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    act(() => useAccountDialog.getState().openAuth());
    expect(screen.getByLabelText('Почта')).toHaveValue('');
  });

  it('вход берёт ник и аватар аккаунта; ошибки — словами', async () => {
    const login = vi.spyOn(authApi, 'login').mockRejectedValueOnce(new ApiRequestError(429, 'too_many_requests', '', 130));
    useAccountDialog.getState().openAuth();
    renderBadge();
    type('Почта', 'owl@example.com');
    type('Пароль', 'secret123');
    press('Войти');
    expect(await screen.findByText(/через 3\sминуты/)).toBeInTheDocument();

    login.mockImplementation(async () => store(account));
    press('Войти');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(useProfile.getState()).toMatchObject({ displayName: 'Сова', avatar: 3 });
  });

  it('во время онлайн-партии войти нельзя', () => {
    useOnlineStore.setState({ phase: 'playing' });
    useAccountDialog.getState().openAuth();
    renderBadge();
    expect(screen.getByRole('alert')).toHaveTextContent('Сначала доиграйте');
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Войти' })).toBeDisabled();
  });

  it('аккаунт: сохранение ждёт сервер, ошибка остаётся в модалке', async () => {
    store(account);
    useProfile.getState().setProfile({ displayName: 'Сова', avatar: 3 });
    const update = vi.spyOn(api, 'updateMe').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    renderBadge();
    fireEvent.click(screen.getByRole('button', { name: /Профиль/ }));
    expect(screen.getByText('owl@example.com')).toBeInTheDocument();
    type('Ник', 'Филин');
    press('Сохранить');
    expect(await screen.findByText(/Сервер недоступен/)).toBeInTheDocument();
    expect(useProfile.getState().displayName).toBe('Сова');

    update.mockRejectedValueOnce(new ApiRequestError(409, 'username_taken', ''));
    type('Имя для друзей', 'busy_name');
    press('Сохранить');
    expect(await screen.findByText('Это имя уже занято.')).toBeInTheDocument();

    update.mockResolvedValueOnce({ ...account, displayName: 'Филин', username: 'free_name' });
    type('Имя для друзей', 'free_name');
    press('Сохранить');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(update).toHaveBeenLastCalledWith({ displayName: 'Филин', username: 'free_name' });
    expect(useProfile.getState().displayName).toBe('Филин');
  });

  it('выход начинает нового гостя', () => {
    store(account);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    renderBadge();
    fireEvent.click(screen.getByRole('button', { name: /Профиль/ }));
    press('Выйти');
    expect(getSession().status).toBe('none');
    expect(useProfile.getState().displayName).toMatch(/^Игрок #\d{3}$/);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('истёкшая сессия: зовёт войти снова', () => {
    localStorage.setItem('chess.auth.expired', '1');
    renderBadge();
    fireEvent.click(screen.getByRole('button', { name: /войдите снова/ }));
    expect(screen.getByText('Сессия закончилась')).toBeInTheDocument();
    press('Войти снова');
    expect(screen.getByRole('dialog', { name: 'Войти' })).toBeInTheDocument();
  });
});
