import type { Profile } from '@chess/contract';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/features/online/api', () => ({
  api: { me: vi.fn(), updateMe: vi.fn() },
  currentAuth: vi.fn(),
}));

import { api, currentAuth } from '@/features/online/api';
import { useProfile } from './profileStore';
import { profileDiff, syncProfile } from './sync';

const server: Profile = {
  id: 'u1',
  username: 'guest_u1',
  isGuest: true,
  displayName: 'Игрок #555',
  avatar: 1,
  avatarUrl: null,
  rating: 1200,
  createdAt: '',
};

describe('синхронизация профиля с сервером (PATCH /me)', () => {
  beforeEach(() => {
    vi.mocked(api.me).mockReset().mockResolvedValue(server);
    vi.mocked(api.updateMe).mockReset().mockResolvedValue(server);
    vi.mocked(currentAuth).mockReset().mockReturnValue({ accessToken: 'a', refreshToken: 'r', profile: server });
    useProfile.getState().setProfile({ displayName: 'Плут', avatar: 3 });
  });

  it('шлёт только отличающиеся поля', async () => {
    expect(profileDiff({ displayName: 'Плут', avatar: 1 })).toEqual({ avatar: 3 });
    expect(profileDiff({ displayName: 'Плут', avatar: 3 })).toEqual({});
    await syncProfile();
    expect(api.updateMe).toHaveBeenCalledWith({ displayName: 'Плут', avatar: 3 });
  });

  it('ничего не шлёт, если сервер уже знает профиль', async () => {
    vi.mocked(api.me).mockResolvedValue({ ...server, displayName: 'Плут', avatar: 3 });
    await syncProfile();
    expect(api.updateMe).not.toHaveBeenCalled();
  });

  it('сервер без PATCH /me (или офлайн) — не падает, профиль остаётся локальным', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.mocked(api.updateMe).mockRejectedValue(new Error('405'));
    await expect(syncProfile()).resolves.toBeUndefined();
    expect(useProfile.getState().displayName).toBe('Плут');
    warn.mockRestore();
  });

  it('без входа гостем сохранение не создаёт гостя', async () => {
    vi.mocked(currentAuth).mockReturnValue(null);
    await syncProfile({ createGuest: false });
    expect(api.me).not.toHaveBeenCalled();
  });
});
