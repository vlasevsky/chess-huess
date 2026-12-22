import type { Game, Move, Profile } from '@chess/contract';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeEngine, SECRET_BEST } from './fakeEngine';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/features/online/api', async (original) => ({
  ...(await original<typeof import('@/features/online/api')>()),
  ApiRequestError: class extends Error {},
  api: { me: vi.fn(), getGame: vi.fn() },
}));
vi.mock('@/features/online/socket', () => ({
  subscribeGame: () => ({ activity: vi.fn(), close: vi.fn() }),
  trackActivity: () => ({ reset: vi.fn(), stop: vi.fn() }),
}));

import { api } from '@/features/online/api';
import { OnlineGame } from '@/features/online/OnlineGame';
import { checkKey, setCheckEngineFactory } from './moveCheckStore';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
const player = (id: string, displayName: string) => ({ id, username: `guest_${id}`, displayName, avatar: 1 as const, rating: 1200, isGuest: true });
const profile = (id: string): Profile => ({ id, username: `guest_${id}`, displayName: id, avatar: 1, isGuest: true, email: null, hasPassword: false, hasGoogle: false, avatarUrl: null, rating: 1200, createdAt: '' });
const game: Game = {
  id: 'g1', mode: 'online', status: 'active', whiteId: 'me', blackId: 'opp',
  white: player('me', 'Я'), black: player('opp', 'Соперник'),
  aiLevel: null, timeControl: null, clock: null, clockRunningSince: null,
  initialFen: START, currentFen: AFTER_E4, pgn: '', result: '*', endReason: null,
  inviteCode: null, drawOfferBy: null, rematchOfferBy: null, rematchDeclined: false, rematchGameId: null,
  createdAt: '', updatedAt: new Date().toISOString(), finishedAt: null,
};
const moves: Move[] = [{ gameId: 'g1', ply: 1, uci: 'e2e4', san: 'e4', fenAfter: AFTER_E4, clockMs: null, createdAt: new Date().toISOString() }];

beforeEach(() => {
  localStorage.clear();
  setCheckEngineFactory(() => fakeEngine());
  vi.mocked(api.getGame).mockResolvedValue({ game, moves });
});
afterEach(() => setCheckEngineFactory(null));

describe('«Проверка хода» онлайн', () => {
  it('после своего хода: проверка у себя, бейдж над e4, счётчик по id партии и цвету', async () => {
    vi.mocked(api.me).mockResolvedValue(profile('me'));
    render(<OnlineGame gameId="g1" code={null} />);
    await screen.findByText('Ход соперника');
    const button = document.querySelector<HTMLButtonElement>('button.review')!;
    expect(button).toBeEnabled();
    await act(async () => {
      fireEvent.click(button);
    });
    expect(await screen.findByText('Проверено')).toBeInTheDocument();
    expect(document.querySelector('[data-mark-square="e4"] .rate-badge')).toHaveTextContent('Отличный');
    expect(JSON.parse(localStorage.getItem(checkKey('g1', 'w'))!)).toMatchObject({ v: 1, ply: 0, cls: 'excellent' });
    expect(document.body.innerHTML).not.toContain(SECRET_BEST.uci);
    expect(document.body.innerHTML).not.toContain(SECRET_BEST.san);
  });

  it('соперник (до своего хода) — кнопка выключена, чужой проверки и бейджа не видит', async () => {
    localStorage.setItem(checkKey('g1', 'w'), JSON.stringify({ v: 1, ply: 0, cls: 'good' }));
    vi.mocked(api.me).mockResolvedValue(profile('opp'));
    render(<OnlineGame gameId="g1" code={null} />);
    await screen.findByText('Ваш ход');
    expect(document.querySelector('button.review')).toBeDisabled();
    expect(screen.getByText('Станет доступна после вашего хода.')).toBeInTheDocument();
    expect(document.querySelector('.rate-badge')).toBeNull();
  });
});
