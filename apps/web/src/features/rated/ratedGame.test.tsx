import type { Game, GameEvent, PlayerInfo, Profile } from '@chess/contract';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn() }), usePathname: () => '/play/g1' }));
vi.mock('@/components/board/GameBoard', () => ({ GameBoard: () => null }));
const api = vi.hoisted(() => ({ me: vi.fn(), getGame: vi.fn(), startSearch: vi.fn() }));
vi.mock('@/features/online/api', async (original) => ({ ...(await original<object>()), api }));
const socket = vi.hoisted(() => ({ onEvent: (() => {}) as (e: GameEvent) => void }));
vi.mock('@/features/online/socket', () => ({
  subscribeGame: (_id: string, h: typeof socket) => {
    socket.onEvent = h.onEvent;
    return { activity: vi.fn(), close: vi.fn() };
  },
  trackActivity: () => ({ reset: vi.fn(), stop: vi.fn() }),
}));

import { OnlineGame } from '@/features/online/OnlineGame';
import { startRated } from './ratedStore';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const FIVE = { initialSec: 300, incrementSec: 0 };
const player = (id: string, displayName: string, over: Partial<PlayerInfo> = {}): PlayerInfo => ({
  id, username: id, displayName, avatar: 1, rating: 1247, isGuest: false, ...over,
});
const game = (over: Partial<Game> = {}): Game => ({
  id: 'g1', mode: 'online', status: 'active', whiteId: 'me', blackId: 'opp', rated: true, ratingChange: null,
  white: player('me', 'Я', { ratingProvisional: true }), black: player('opp', 'Лис', { rating: 1263 }),
  aiLevel: null, timeControl: FIVE, clock: { w: 300_000, b: 300_000 }, clockRunningSince: null,
  initialFen: START, currentFen: START, pgn: '', result: '*', endReason: null, inviteCode: null, drawOfferBy: null,
  rematchOfferBy: null, rematchDeclined: false, rematchGameId: null, createdAt: '', updatedAt: '', finishedAt: null, ...over,
});
const open = async (g: Game) => {
  api.getGame.mockResolvedValue({ game: g, moves: [] });
  render(<OnlineGame gameId="g1" code={null} />);
  await act(async () => {});
};
const rating = (plate: 'top' | 'bottom') => within(screen.getByTestId(`plate-${plate}`)).queryByTestId('plate-rating');

beforeEach(() => {
  localStorage.clear();
  push.mockReset();
  for (const f of Object.values(api)) f.mockReset();
  api.me.mockResolvedValue({ id: 'me', displayName: 'Я', avatar: 1 } as Profile);
  startRated('me');
});

describe('Рейтинговая партия', () => {
  it('рейтинг на обеих плашках, без «?» и в калибровке, режим в статусе, «Отменить» нет', async () => {
    await open(game());
    expect(rating('top')).toHaveTextContent(/^рейтинг 1263$/);
    expect(rating('bottom')).toHaveTextContent(/^рейтинг 1247$/);
    expect(screen.getByText('Рейтинговая · 5+0')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Отменить' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Сдаться' })).toBeInTheDocument();
  });

  it('в партии с другом рейтинга нет, «Отменить» есть', async () => {
    await open(game({ rated: false }));
    expect(rating('top')).toBeNull();
    expect(screen.getByText('С другом по ссылке · 5+0')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Отменить' })).toBeInTheDocument();
  });

  it.each([
    [{ before: 1247, after: 1261 }, '1261 (+14)', '1-0'],
    [{ before: 1247, after: 1230 }, '1230 (−17)', '0-1'],
    [{ before: 1247, after: 1247 }, '1247 (0)', '1/2-1/2'],
  ] as const)('итог: %o', async (w, text, result) => {
    await open(game({ status: 'finished', result, endReason: 'agreement', ratingChange: { w, b: { before: 1263, after: 1250 } } }));
    fireEvent.click(screen.getByRole('button', { name: /^Итоги/ }));
    expect(screen.getByTestId('rating-result')).toHaveTextContent(text);
    expect(screen.getByTestId('rating-result')).toHaveTextContent('Первые 10 партий рейтинг уточняется');
  });

  it('«Новая партия» сразу ищет соперника с тем же временем', async () => {
    api.startSearch.mockResolvedValue({ search: { timeControl: FIVE, startedAt: new Date().toISOString() }, gameId: null });
    await open(game({ status: 'finished', result: '1-0', endReason: 'resign', ratingChange: { w: { before: 1, after: 2 }, b: { before: 2, after: 1 } } }));
    fireEvent.click(screen.getByRole('button', { name: /^Итоги/ }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Новая партия' })));
    expect(api.startSearch).toHaveBeenCalledWith(FIVE);
    expect(push).toHaveBeenCalledWith('/');
  });

  it('отменённая партия рейтинг не меняет', async () => {
    await open(game({ status: 'aborted' }));
    expect(screen.getByRole('dialog', { name: 'Итог партии' })).toHaveTextContent('Рейтинг не изменился');
    expect(screen.queryByTestId('rating-result')).toBeNull();
    expect(screen.getByRole('button', { name: 'Новая партия' })).toBeInTheDocument();
  });
});
