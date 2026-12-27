import { useAlbumStore } from '@/features/album/albumStore';
import { beforeEach, describe, expect, it } from 'vitest';
import { cleanName, isAvatar, nameError, randomGuestName } from './profile';
import { PROFILE_KEY, useProfile } from './profileStore';

describe('ник гостя', () => {
  it('по умолчанию «Игрок #NNN», NNN — 100–999', () => {
    expect(randomGuestName(() => 0)).toBe('Игрок #100');
    expect(randomGuestName(() => 0.999)).toBe('Игрок #999');
    expect(useProfile.getState().displayName).toMatch(/^Игрок #[1-9]\d\d$/);
  });

  it('валидация: 1–16 символов Unicode после trim', () => {
    expect(nameError('  ')).toBe('Введите ник');
    expect(nameError('  Маг  ')).toBeNull();
    expect(nameError('а'.repeat(16))).toBeNull();
    expect(nameError('а'.repeat(17))).toMatch(/16/);
    // Эмодзи — один символ, хотя в UTF-16 их два.
    expect(nameError('🐉'.repeat(16))).toBeNull();
  });

  it('управляющие символы и пробелы по краям срезаются', () => {
    expect(cleanName(' Плут\u0007 ')).toBe('Плут');
  });
});

it('все монстры альбома 1–20 допустимы как аватар (CHE-301)', () => {
  expect([0, 1, 3, 4, 20, 21].map(isAvatar)).toEqual([false, true, true, true, true, false]);
});

describe('профиль в localStorage', () => {
  beforeEach(() => localStorage.clear());

  it('сохранённый ник и аватар переживают перезагрузку', async () => {
    useProfile.getState().setProfile({ displayName: '  Алхимик  ', avatar: 2 });
    expect(JSON.parse(localStorage.getItem(PROFILE_KEY)!).state).toEqual({ displayName: 'Алхимик', avatar: 2 });
    useProfile.setState({ displayName: 'Игрок #100', avatar: 1 }, false);
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ state: { displayName: 'Алхимик', avatar: 2 }, version: 1 }));
    await useProfile.persist.rehydrate();
    expect(useProfile.getState()).toMatchObject({ displayName: 'Алхимик', avatar: 2 });
  });

  it('битые значения из localStorage не принимаются', async () => {
    useProfile.setState({ displayName: 'Игрок #321', avatar: 1 });
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ state: { displayName: '', avatar: 21 }, version: 1 }));
    await useProfile.persist.rehydrate();
    expect(useProfile.getState()).toMatchObject({ displayName: 'Игрок #321', avatar: 1 });
  });

  it('аватар, выбранный до CHE-181, остаётся и открыт в альбоме без точки «новый»', async () => {
    useAlbumStore.setState({ owned: [1], unseen: false });
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ state: { displayName: 'Маг', avatar: 2 }, version: 1 }));
    await useProfile.persist.rehydrate();
    expect(useProfile.getState().avatar).toBe(2);
    expect(useAlbumStore.getState()).toMatchObject({ owned: [1, 2], unseen: false });
  });
});
