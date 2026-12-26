import type { Game, GameEvent, Move, Profile } from '@chess/contract';
import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SocketStatus } from './socket';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/components/board/GameBoard', () => ({ GameBoard: () => null }));
vi.mock('./api', async (original) => ({
  ...(await original<typeof import('./api')>()),
  ApiRequestError: class extends Error {},
  api: { me: vi.fn(), getGame: vi.fn(), move: vi.fn() },
}));

const handlers: { onEvent?: (e: GameEvent) => void; onStatus?: (s: SocketStatus) => void } = {};
vi.mock('./socket', () => ({
  subscribeGame: (_id: string, h: typeof handlers) => {
    Object.assign(handlers, h);
    return { activity: vi.fn(), close: vi.fn() };
  },
  trackActivity: () => ({ reset: vi.fn(), stop: vi.fn() }),
}));

import { useBoardStore } from '@/components/board/game/boardStore';
import { DEFAULT_SETTINGS, useSettings } from '@/features/settings/settingsStore';
import { api } from './api';
import { OnlineGame } from './OnlineGame';
import { useOnlineStore } from './onlineStore';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
const AFTER_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2';
const AFTER_D5 = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2';
const NOW = new Date().toISOString();
const me: Profile = { id: 'me', username: 'guest_me', displayName: 'Я', avatar: 1, isGuest: true, email: null, hasPassword: false, hasGoogle: false, avatarUrl: null, rating: 1200, createdAt: '' };
const player = (id: string, displayName: string) => ({ id, username: `guest_${id}`, displayName, avatar: 1 as const, rating: 1200, isGuest: true });

function game(over: Partial<Game> = {}): Game {
  return {
    id: 'g1', mode: 'online', status: 'active', whiteId: 'me', blackId: 'opp',
    white: player('me', 'Я'), black: player('opp', 'Соперник'),
    aiLevel: null, timeControl: { initialSec: 180, incrementSec: 2 },
    clock: { w: 170_000, b: 180_000 }, clockRunningSince: null,
    initialFen: START, currentFen: AFTER_E4, pgn: '', result: '*', endReason: null,
    inviteCode: 'abc12345', drawOfferBy: null, rematchOfferBy: null, rematchDeclined: false, rematchGameId: null, createdAt: '', updatedAt: '', finishedAt: null, ...over,
  };
}

const move = (ply: number, uci: string, san: string, fenAfter: string): Move => ({
  gameId: 'g1', ply, uci, san, fenAfter, clockMs: null, createdAt: NOW,
});
const E4 = move(1, 'e2e4', 'e4', AFTER_E4);

async function open() {
  vi.mocked(api.me).mockResolvedValue(me);
  vi.mocked(api.getGame).mockResolvedValue({ game: game(), moves: [E4] });
  render(<OnlineGame gameId="g1" code={null} />);
  await screen.findByText('Ход соперника');
  act(() => handlers.onStatus!('online'));
}

const square = (sq: string) => act(() => useBoardStore.getState().onSquare?.(sq));
const opponent = (m: Move) =>
  act(() => handlers.onEvent!({ type: 'move', move: m, game: { currentFen: m.fenAfter, clock: { w: 170_000, b: 178_000 }, clockRunningSince: NOW }, serverNow: NOW } as GameEvent));

beforeEach(() => {
  vi.clearAllMocks();
  useSettings.getState().setSettings({ ...DEFAULT_SETTINGS, premoves: true });
  vi.mocked(api.move).mockImplementation(async (_id, uci, ply) => ({
    game: game({ currentFen: 'x' }),
    move: move(ply, uci, 'Nf3', 'x'),
  }));
});

describe('онлайн: предходы (CHE-62)', () => {
  it('предход уходит на сервер сразу после хода соперника', async () => {
    await open();
    square('g1');
    square('f3');
    expect(useBoardStore.getState().premove).toEqual(['g1', 'f3']);
    expect(api.move).not.toHaveBeenCalled();
    opponent(move(2, 'e7e5', 'e5', AFTER_E5));
    expect(api.move).toHaveBeenCalledWith('g1', 'g1f3', 3);
    expect(useBoardStore.getState().premove).toBeNull();
  });

  it('нелегальный предход тихо сбрасывается', async () => {
    await open();
    square('e4');
    square('e5');
    opponent(move(2, 'e7e5', 'e5', AFTER_E5)); // e5 занята — ход пешкой вперёд нелегален
    expect(api.move).not.toHaveBeenCalled();
    expect(useBoardStore.getState().premove).toBeNull();
    expect(useOnlineStore.getState().moves).toHaveLength(2);
  });

  it('взятие предходом срабатывает, если соперник подставил фигуру', async () => {
    await open();
    square('e4');
    square('d5');
    opponent(move(2, 'd7d5', 'd5', AFTER_D5));
    expect(api.move).toHaveBeenCalledWith('g1', 'e4d5', 3);
  });

  it('реконнект сбрасывает предход; с выключенной настройкой поставить нельзя', async () => {
    await open();
    square('g1');
    square('f3');
    act(() => handlers.onStatus!('reconnecting'));
    expect(useBoardStore.getState().premove).toBeNull();
    act(() => handlers.onStatus!('online'));

    act(() => useSettings.getState().setPremoves(false));
    square('g1');
    square('f3');
    expect(useBoardStore.getState().premove).toBeNull();
    expect(useBoardStore.getState().input.selected).toBeNull();
  });

  it('очередь соперника без предходов: нажатие на фигуру объясняет ожидание, хода нет (CHE-282)', async () => {
    await open();
    act(() => useSettings.getState().setPremoves(false));
    square('d5');
    expect(screen.queryByTestId('move-hint')).toBeNull(); // пустая клетка
    square('g1');
    expect(screen.getByTestId('move-hint')).toHaveTextContent('Сейчас ход соперника');
    expect(screen.getByText('Ход соперника')).toBeInTheDocument();
    opponent(move(2, 'e7e5', 'e5', AFTER_E5));
    expect(screen.queryByTestId('move-hint')).toBeNull();
    expect(api.move).not.toHaveBeenCalled();
  });

  it('с предходами: чужая фигура — ожидание, бросок не туда выбор не снимает (CHE-282)', async () => {
    await open();
    square('e7');
    expect(screen.getByTestId('move-hint')).toHaveTextContent('Сейчас ход соперника');
    square('g1');
    act(() => useBoardStore.getState().onSquare?.('g4', true));
    expect(screen.getByTestId('move-hint')).toHaveTextContent('Этой фигурой сюда нельзя');
    expect(useBoardStore.getState().input.selected).toBe('g1');
    expect(useBoardStore.getState().premove).toBeNull();
  });
});
