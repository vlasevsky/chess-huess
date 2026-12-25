import type { FriendsState, PlayerEvent } from '@chess/contract';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { challenge, friend, player, state } from './testing';

const server = vi.hoisted(() => ({
  state: null as unknown as FriendsState,
  tabs: [] as { onEvent: (e: PlayerEvent) => void; onConnected: () => void }[],
}));
const api = vi.hoisted(() => ({
  friends: vi.fn(),
  friendAction: vi.fn(),
  challenge: vi.fn(),
  answerChallenge: vi.fn(),
  getGame: vi.fn(),
}));
const online = vi.hoisted(() => ({ phase: 'loading' }));

class Fail extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}
vi.mock('@/features/online/api', () => ({ api, errorCode: (e: unknown) => (e as Fail).code ?? 'network' }));
vi.mock('@/features/online/onlineStore', () => ({ useOnlineStore: { getState: () => online } }));
vi.mock('@/features/online/socket', () => ({
  subscribePlayer: (_id: string, h: (typeof server.tabs)[number]) => {
    server.tabs.push(h);
    h.onConnected();
    return { close: () => (server.tabs = server.tabs.filter((t) => t !== h)) };
  },
}));

type Tab = typeof import('./friendStore');
let stops: (() => void)[] = [];

/** Вкладка: свой экземпляр стора, общий сервер. */
async function tab(me = 'me'): Promise<Tab> {
  vi.resetModules();
  sessionStorage.clear();
  const m = await import('./friendStore');
  stops.push(m.startFriends(me));
  await flush();
  return m;
}
const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
type Bare<T> = T extends unknown ? Omit<T, 'serverNow'> : never;
async function emit(...events: Bare<PlayerEvent>[]) {
  for (const e of events) for (const t of server.tabs) t.onEvent({ ...e, serverNow: new Date().toISOString() } as PlayerEvent);
  await flush();
}
const closed = (id: string, reason: 'accepted' | 'declined' | 'cancelled' | 'expired', gameId: string | null = null) =>
  ({ type: 'challenge_closed', challengeId: id, playerId: 'bob', reason, gameId }) as const;

beforeEach(() => {
  server.state = state();
  server.tabs = [];
  online.phase = 'loading';
  for (const f of Object.values(api)) f.mockReset();
  api.friends.mockImplementation(async () => server.state);
  api.getGame.mockRejectedValue(new Fail('not_found'));
});
afterEach(() => {
  for (const s of stops) s();
  stops = [];
  vi.useRealTimers();
});

describe('личный канал', () => {
  it('событие перечитывает список, повторное чтение после переподключения находит пропущенное', async () => {
    const { useFriends } = await tab();
    server.state = state({ incoming: [{ player: player('bob'), createdAt: '' }] });
    await emit({ type: 'friends_changed' });
    expect(useFriends.getState().data.incoming).toHaveLength(1);

    server.state = state({ friends: [friend('bob')] });
    server.tabs[0]!.onConnected();
    await flush();
    expect(useFriends.getState().data.friends[0]!.player.id).toBe('bob');
    expect(useFriends.getState().data.incoming).toHaveLength(0);
  });

  it('событие во время чтения: устаревший ответ не затирает новый', async () => {
    const { useFriends } = await tab();
    let release!: (s: FriendsState) => void;
    api.friends.mockImplementationOnce(() => new Promise<FriendsState>((r) => (release = r)));
    const stale = server.state;
    void useFriends.getState().refresh();
    server.state = state({ friends: [friend('bob')] });
    await emit({ type: 'friends_changed' });
    release(stale);
    await flush();
    expect(useFriends.getState().data.friends).toHaveLength(1);
  });

  it('статус друга меняется без запроса', async () => {
    server.state = state({ friends: [friend('bob', false)] });
    const { useFriends } = await tab();
    const calls = api.friends.mock.calls.length;
    await emit({ type: 'friend_online', playerId: 'bob', online: true });
    expect(useFriends.getState().data.friends[0]!.online).toBe(true);
    expect(api.friends).toHaveBeenCalledTimes(calls);
  });

  it('сервер без друзей: канал не открывается, повторяем всё реже; выход чистит всё', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    api.friends.mockRejectedValue(new Fail('not_found'));
    const { useFriends } = await tab();
    expect(useFriends.getState().status).toBe('error');
    expect(server.tabs).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(api.friends).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(9_000);
    expect(api.friends).toHaveBeenCalledTimes(2);
    api.friends.mockImplementation(async () => server.state);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(useFriends.getState().status).toBe('ready');
    expect(server.tabs).toHaveLength(1);
    stops.pop()!();
    expect(useFriends.getState()).toMatchObject({ playerId: null, status: 'idle' });
    expect(server.tabs).toHaveLength(0);
  });
});

describe('вызов', () => {
  const sent = challenge('c1', 'me', 'bob');
  const got = challenge('c2', 'bob', 'me');

  async function sender() {
    api.challenge.mockImplementation(async () => {
      server.state = state({ challenges: [sent] });
      return sent;
    });
    const t = await tab();
    await t.useFriends.getState().challenge({ playerId: 'bob', color: 'w', timeControl: null });
    await emit({ type: 'friends_changed' });
    return t;
  }

  it('приняли: партию открывает вкладка, которая вызвала; соседняя только сообщает', async () => {
    const other = await tab();
    const mine = await sender();
    expect(other.useFriends.getState().data.challenges).toHaveLength(1);
    server.state = state();
    await emit(closed('c1', 'accepted', 'c1'), { type: 'friends_changed' });
    expect(mine.useFriends.getState()).toMatchObject({ openGame: 'c1', notices: [] });
    expect(other.useFriends.getState().openGame).toBeNull();
    expect(other.useFriends.getState().notices).toEqual([{ id: 'c1', name: 'BOB', kind: 'accepted', gameId: 'c1' }]);
  });

  it('идёт другая онлайн-партия: из неё не выдёргивает', async () => {
    const { useFriends } = await sender();
    online.phase = 'playing';
    await emit(closed('c1', 'accepted', 'c1'));
    expect(useFriends.getState().openGame).toBeNull();
    expect(useFriends.getState().notices[0]).toMatchObject({ kind: 'accepted', gameId: 'c1' });
  });

  it('событие пропало из-за обрыва: партия находится по id вызова', async () => {
    const { useFriends } = await sender();
    server.state = state();
    api.getGame.mockResolvedValue({ game: { id: 'c1', status: 'active' }, moves: [] });
    server.tabs[0]!.onConnected();
    await flush();
    expect(useFriends.getState().openGame).toBe('c1');
    // Опоздавшее событие второй раз ничего не делает.
    useFriends.getState().gameOpened();
    await emit(closed('c1', 'accepted', 'c1'));
    expect(useFriends.getState()).toMatchObject({ openGame: null, notices: [] });
  });

  it('отклонён или истёк — сообщаем; отозвал сам — молчим', async () => {
    const { useFriends } = await sender();
    await emit(closed('c1', 'declined'));
    expect(useFriends.getState().notices).toMatchObject([{ kind: 'declined', name: 'BOB' }]);
    expect(useFriends.getState().data.challenges).toHaveLength(0);
    useFriends.getState().closeNotice('c1');

    const own = challenge('c3', 'me', 'bob');
    server.state = state({ challenges: [own] });
    await emit({ type: 'friends_changed' });
    api.answerChallenge.mockImplementation(async () => {
      server.state = state();
      await emit(closed('c3', 'cancelled'), { type: 'friends_changed' });
      return { gameId: null };
    });
    await useFriends.getState().dismiss(own);
    expect(api.answerChallenge).toHaveBeenCalledWith('c3', 'cancel');
    expect(useFriends.getState()).toMatchObject({ notices: [], openGame: null });
  });

  it('отзыв опоздал, вызов уже приняли: партия всё равно открывается', async () => {
    const { useFriends } = await sender();
    api.answerChallenge.mockImplementation(async () => {
      server.state = state();
      await emit(closed('c1', 'accepted', 'c1'), { type: 'friends_changed' });
      throw new Fail('not_found');
    });
    await useFriends.getState().dismiss(sent);
    await flush();
    expect(useFriends.getState().openGame).toBe('c1');
  });

  it('ответ в одной вкладке убирает уведомление в другой', async () => {
    server.state = state({ challenges: [got] });
    const a = await tab();
    const b = await tab();
    api.answerChallenge.mockImplementation(async () => {
      server.state = state();
      await emit(closed('c2', 'accepted', 'c2'), { type: 'friends_changed' });
      return { gameId: 'c2' };
    });
    await a.useFriends.getState().accept('c2');
    expect(a.useFriends.getState().openGame).toBe('c2');
    expect(b.useFriends.getState()).toMatchObject({ openGame: null, notices: [] });
    expect(b.useFriends.getState().data.challenges).toHaveLength(0);
  });

  it('вызов уже закрыт: ошибка видна, список перечитан', async () => {
    server.state = state({ challenges: [got] });
    const { useFriends } = await tab();
    server.state = state();
    api.answerChallenge.mockRejectedValue(new Fail('not_found'));
    await expect(useFriends.getState().accept('c2')).rejects.toThrow('not_found');
    await flush();
    expect(useFriends.getState().data.challenges).toHaveLength(0);
  });

  const started = { game: { id: 'c2', status: 'active' }, moves: [] };

  it('ответ на «Принять» потерялся: повтор открывает уже начатую партию (CHE-265)', async () => {
    server.state = state({ challenges: [got] });
    const { useFriends } = await tab();
    api.answerChallenge.mockRejectedValueOnce(new Fail('network')).mockRejectedValueOnce(new Fail('not_found'));
    await expect(useFriends.getState().accept('c2')).rejects.toThrow('network');
    expect(useFriends.getState().data.challenges).toHaveLength(1);
    api.getGame.mockResolvedValue(started);
    await useFriends.getState().accept('c2');
    expect(useFriends.getState()).toMatchObject({ openGame: 'c2', data: { challenges: [] } });
  });

  it('ответ потерялся, а вызов уже пропал из списка: партия находится сама и открывается один раз (CHE-265)', async () => {
    server.state = state({ challenges: [got] });
    const { useFriends } = await tab();
    api.answerChallenge.mockRejectedValue(new Fail('network'));
    await expect(useFriends.getState().accept('c2')).rejects.toThrow('network');
    api.getGame.mockResolvedValue(started);
    server.state = state();
    server.tabs[0]!.onConnected();
    await flush();
    expect(useFriends.getState().openGame).toBe('c2');
    useFriends.getState().gameOpened();
    await emit(closed('c2', 'accepted', 'c2'));
    expect(useFriends.getState().openGame).toBeNull();
  });

  it('ответ на мой вызов потерялся: повтор находит его, вторая попытка с другими условиями — нет (CHE-265)', async () => {
    const { useFriends } = await tab();
    const req = { playerId: 'bob', color: 'w', timeControl: { incrementSec: 2, initialSec: 180 } } as const;
    api.challenge.mockRejectedValueOnce(new Fail('network')).mockRejectedValue(new Fail('challenge_exists'));
    await expect(useFriends.getState().challenge(req)).rejects.toThrow('network');
    server.state = state({ challenges: [sent] });
    await expect(useFriends.getState().challenge({ ...req, color: 'b' })).rejects.toThrow('challenge_exists');
    await useFriends.getState().challenge(req);
    expect(useFriends.getState().data.challenges).toEqual([sent]);
    // Партию откроет эта вкладка: вызов отправила она.
    await emit(closed('c1', 'accepted', 'c1'));
    expect(useFriends.getState().openGame).toBe('c1');
  });
});
