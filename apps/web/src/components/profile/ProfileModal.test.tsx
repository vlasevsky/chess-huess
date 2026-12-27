import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/features/profile/sync', () => ({ syncProfile: vi.fn(() => Promise.resolve()) }));

import { useAlbumStore } from '@/features/album/albumStore';
import { syncProfile } from '@/features/profile/sync';
import { useProfile } from '@/features/profile/profileStore';
import { DEFAULT_SETTINGS, SETTINGS_KEY, useSettings } from '@/features/settings/settingsStore';
import { AccountDialogs } from '@/components/account/AccountDialogs';
import { GuestBadge } from './GuestBadge';

const renderBadge = () =>
  render(
    <>
      <GuestBadge />
      <AccountDialogs />
    </>,
  );

const open = () => {
  renderBadge();
  fireEvent.click(screen.getByRole('button', { name: /Профиль/ }));
  return screen.getByRole('dialog', { name: 'Профиль и настройки' });
};

describe('модалка профиля', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(syncProfile).mockClear();
    useAlbumStore.setState({ owned: [1, 2] });
    useProfile.getState().setProfile({ displayName: 'Игрок #482', avatar: 1 });
    useSettings.setState(DEFAULT_SETTINGS);
  });

  it('плашка гостя показывает ник и аватар', () => {
    renderBadge();
    expect(screen.getByRole('button', { name: 'Профиль: Игрок #482' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Аватар: Рожок' })).toBeInTheDocument();
  });

  it('«Сохранить» пишет ник, аватар и настройки в localStorage и отправляет профиль на сервер', () => {
    open();
    fireEvent.change(screen.getByLabelText('Ник'), { target: { value: ' Ночная Сова ' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Сквиш' }));
    fireEvent.click(screen.getByLabelText('Показывать доступные ходы'));
    fireEvent.click(screen.getByLabelText('Сразу превращать пешку в ферзя'));
    const premoves = screen.getByRole('switch', { name: 'Предходы' });
    expect(premoves).toBeChecked();
    expect(premoves).toHaveAccessibleDescription('Запланировать свой ход, пока думает соперник.');
    fireEvent.click(premoves);
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(useProfile.getState()).toMatchObject({ displayName: 'Ночная Сова', avatar: 2 });
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!).state).toEqual({
      showMoves: false,
      autoQueen: true,
      premoves: false,
      notation: 'figurine',
      showCoords: true,
      pieceSet: 'master-hall',
      sound: true,
      reduceMotion: false,
    });
    expect(syncProfile).toHaveBeenCalledWith({ createGuest: false });
    expect(screen.getByRole('button', { name: 'Профиль: Ночная Сова' })).toBeInTheDocument();
  });

  it('на аватарку можно поставить только монстров, открытых в альбоме (включая №4–20 без заглушки Рожка)', () => {
    useAlbumStore.setState({ owned: [1] });
    open();
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    expect(screen.getByRole('radio', { name: 'Рожок' })).toBeChecked();
    act(() => void useAlbumStore.getState().unlock(8));
    fireEvent.click(screen.getByRole('radio', { name: 'Король' }));
    expect(screen.queryByText(/соперникам показываем Рожка/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(useProfile.getState().avatar).toBe(8);
    expect(screen.getByRole('img', { name: 'Аватар: Король' })).toBeInTheDocument();
  });

  it('«Отмена» и Esc ничего не меняют', () => {
    open();
    fireEvent.change(screen.getByLabelText('Ник'), { target: { value: 'Другой' } });
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    expect(useProfile.getState().displayName).toBe('Игрок #482');

    fireEvent.click(screen.getByRole('button', { name: /Профиль/ }));
    fireEvent.click(screen.getByLabelText('Сразу превращать пешку в ферзя'));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(useSettings.getState().autoQueen).toBe(false);
    expect(syncProfile).not.toHaveBeenCalled();
  });

  it('пустой или длинный ник не сохраняется', () => {
    open();
    const input = screen.getByLabelText('Ник');
    fireEvent.change(input, { target: { value: '   ' } });
    expect(screen.getByText('Введите ник')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled();
    fireEvent.change(input, { target: { value: 'x'.repeat(17) } });
    expect(screen.getByText('Не длиннее 16 символов')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled();
    fireEvent.change(input, { target: { value: 'x'.repeat(16) } });
    expect(screen.getByText('16/16')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeEnabled();
  });
});
