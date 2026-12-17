import type { Game, GameEvent, Profile } from '@chess/contract';
import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SocketStatus } from './socket';

vi.mock('@/components/scene/SceneLoader', () => ({ SceneLoader: () => null }));
vi.mock('./api', () => ({
  ApiRequestError: class extends Error {},
  api: { me: vi.fn(), getGame: vi.fn() },
}));

const handlers: { onEvent?: (e: GameEvent) => void; onStatus?: (s: SocketStatus) => void } = {};
vi.mock('./socket', () => ({
  subscribeGame: (_id: string, h: typeof handlers) => {
    Object.assign(handlers, h);
    return { activity: vi.fn(), close: vi.fn() };
  },
  trackActivity: () => ({ reset: vi.fn(), stop: vi.fn() }),
}));

import { api } from './api';
import { OnlineGame } from './OnlineGame';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const NOW = new Date().toISOString();
const me: Profile = { id: 'me', username: 'guest_me', displayName: 'Я', avatar: 1, isGuest: true, avatarUrl: null, rating: 1200, createdAt: '' };
const player = (id: string, displayName: string) => ({ id, username: `guest_${id}`, displayName, avatar: 1 as const, rating: 1200, isGuest: true });

function game(over: Partial<Game> = {}): Game {
  return {
    id: 'g1', mode: 'online', status: 'active', whiteId: 'me', blackId: 'opp',
    white: player('me', 'Я'), black: player('opp', 'Соперник'),
    aiLevel: null, timeControl: { initialSec: 180, incrementSec: 2 },
    clock: { w: 25_000, b: 180_000 }, clockRunningSince: null,
    initialFen: START, currentFen: START, pgn: '', result: '*', endReason: null,
    inviteCode: 'abc12345', drawOfferBy: null, createdAt: '', updatedAt: '', ...over,
  };
}

async function open(g: Game) {
  vi.mocked(api.me).mockResolvedValue(me);
  vi.mocked(api.getGame).mockResolvedValue({ game: g, moves: [] });
  render(<OnlineGame gameId="g1" code={null} />);
  await screen.findByText('Ваш ход');
}

beforeEach(() => vi.clearAllMocks());

describe('онлайн-HUD: часы и баннеры', () => {
  it('часы на плашках; меньше 30 с — тревожный цвет и пульсация у того, чей ход', async () => {
    await open(game());
    const mine = screen.getByRole('timer', { name: 'Ваши часы' });
    const theirs = screen.getByRole('timer', { name: 'Часы соперника' });
    expect(mine).toHaveTextContent('0:25');
    expect(mine).toHaveClass('low', 'pulse');
    expect(theirs).toHaveTextContent('3:00');
    expect(theirs).not.toHaveClass('low');
  });

  it('«Без лимита» — часов нет', async () => {
    await open(game({ timeControl: null, clock: null }));
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
  });

  it('обрыв связи и офлайн соперника — баннер, партия остаётся на экране', async () => {
    await open(game());
    act(() => handlers.onStatus!('online'));
    act(() => handlers.onEvent!({ type: 'presence', status: { w: 'online', b: 'online' }, serverNow: NOW }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    act(() => handlers.onEvent!({ type: 'presence', status: { w: 'online', b: 'offline' }, serverNow: NOW }));
    expect(screen.getByRole('status')).toHaveTextContent('Соперник переподключается…');

    act(() => handlers.onStatus!('reconnecting'));
    expect(screen.getByRole('status')).toHaveTextContent('Соединение потеряно, переподключаемся…');
    expect(screen.getByText('Ваш ход')).toBeInTheDocument();

    act(() => handlers.onStatus!('online'));
    act(() => handlers.onEvent!({ type: 'presence', status: { w: 'online', b: 'idle' }, serverNow: NOW }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByText('отошёл')).toBeInTheDocument();
  });

  it('взятые фигуры и перевес — по currentFen, на плашке взявшего', async () => {
    // Чёрные взяли коня: у соперника (сверху) конь и +3.
    await open(game({ currentFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/R1BQKBNR w KQkq - 0 1' }));
    expect(screen.getByTestId('plate-top')).toContainElement(screen.getByRole('img', { name: 'Взято: конь. Перевес +3' }));
    expect(screen.getByTestId('plate-bottom').querySelector('.play-material')).toBeNull();
  });
});
