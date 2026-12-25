import type { Profile } from '@chess/contract';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/components/board/GameBoard', () => ({ GameBoard: () => null }));
vi.mock('./api', async (original) => ({
  ...(await original<typeof import('./api')>()),
  api: { me: vi.fn(), updateMe: vi.fn(), getGame: vi.fn(), invite: vi.fn() },
}));

import { api, ApiRequestError } from './api';
import { OnlineGame } from './OnlineGame';

/** Экран «ссылка не сработала»: причина и безопасный следующий шаг (CHE-288). */
const me: Profile = { id: 'me', username: 'guest_me', displayName: 'Я', avatar: 1, isGuest: true, email: null, hasPassword: false, hasGoogle: false, avatarUrl: null, rating: 1200, createdAt: '' };
const creator = { id: 'opp', username: 'guest_opp', displayName: 'Игрок #202', avatar: 1 as const, rating: 1200, isGuest: true };
const mocked = vi.mocked(api);

beforeEach(() => {
  vi.clearAllMocks();
  mocked.me.mockResolvedValue(me);
  mocked.getGame.mockRejectedValue(new ApiRequestError(404, 'not_found', ''));
});

const show = () => render(<OnlineGame gameId="g1" code="abc12345" />);
const href = (name: string) => screen.getByRole('link', { name }).getAttribute('href');

it('занято: ни соперников, ни хода партии, выход — новое приглашение или главная', async () => {
  mocked.invite.mockResolvedValue({ gameId: 'g1', status: 'active', creator, creatorColor: 'w', timeControl: null, closeReason: null });
  show();
  expect(await screen.findByRole('heading', { name: 'Место уже занято' })).toBeVisible();
  expect(document.body).not.toHaveTextContent('Игрок #202');
  expect(href('Создать приглашение')).toBe('/play');
  expect(href('На главную')).toBe('/');
  expect(screen.getByRole('button', { name: 'Войти в аккаунт' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Попробовать ещё раз' })).toBeNull();
});

it('обрыв: свой текст и повтор, при возвращении связи — сам', async () => {
  mocked.getGame.mockRejectedValue(new TypeError('Failed to fetch'));
  show();
  expect(await screen.findByRole('alert')).toHaveTextContent('Нет связи с сервером');
  fireEvent.click(screen.getByRole('button', { name: 'Попробовать ещё раз' }));
  expect(await screen.findByRole('button', { name: 'Попробовать ещё раз' })).toBeEnabled();

  mocked.getGame.mockRejectedValue(new ApiRequestError(404, 'not_found', ''));
  mocked.invite.mockResolvedValue({ gameId: 'g1', status: 'waiting', creator, creatorColor: 'w', timeControl: null });
  act(() => void window.dispatchEvent(new Event('online')));
  expect(await screen.findByRole('button', { name: 'Принять вызов' })).toBeVisible();
});
