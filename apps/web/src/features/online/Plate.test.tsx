import type { PlayerInfo } from '@chess/contract';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/scene/SceneLoader', () => ({ SceneLoader: () => null }));

import { useProfile } from '@/features/profile/profileStore';
import { Plate } from './OnlineGame';

const opponent: PlayerInfo = {
  id: 'o',
  username: 'guest_o',
  displayName: 'Ночная Сова',
  avatar: 3,
  rating: 1200,
  isGuest: true,
};

describe('плашки онлайн-партии', () => {
  it('соперник — ник и аватар из PlayerInfo', () => {
    render(<Plate info={opponent} color="b" presence="online" active={false} pos="top" />);
    expect(screen.getByText('Ночная Сова')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Аватар: Плут' })).toBeInTheDocument();
    expect(screen.queryByText('guest_o')).not.toBeInTheDocument();
  });

  it('свой — ник и аватар из локального профиля', () => {
    useProfile.getState().setProfile({ displayName: 'Страж ворот', avatar: 1 });
    render(<Plate info={{ ...opponent, displayName: 'старое' }} color="w" presence="online" active pos="bottom" you />);
    expect(screen.getByText('Страж ворот')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Аватар: Страж' })).toBeInTheDocument();
  });

  it('сервер без displayName/avatar — «Соперник» и нейтральный кружок', () => {
    const legacy = { id: 'o', username: 'guest_o', rating: 1200, isGuest: true } as unknown as PlayerInfo;
    render(<Plate info={legacy} color="b" presence="offline" active={false} pos="top" />);
    expect(screen.getByText('Соперник')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });
});
