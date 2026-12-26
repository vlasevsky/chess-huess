import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readHistory, recordHistoryGame, clearHistory } from './historyStore';
import { entry, fail, fakeServer, finished, left, seed, signIn, tokens, uuid } from './testing';
import { transferHistory, useTransfer, watchTransfer } from './transfer';

let server: ReturnType<typeof fakeServer>;
let stop: () => void = () => {};
const status = () => useTransfer.getState().status;

beforeEach(() => {
  server = fakeServer();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  stop();
  stop = () => {};
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('перенос партий с ИИ в аккаунт', () => {
  it('гость ничего не отправляет, после входа уходит вся история и только один раз', async () => {
    seed(entry(2), entry(1));
    signIn(tokens('g', true));
    stop = watchTransfer();
    await transferHistory();
    expect(server.calls).toEqual([]);

    signIn(tokens('a'));
    await transferHistory();
    expect(server.saved.map((s) => s.id).sort()).toEqual([uuid(1), uuid(2)]);
    expect(server.saved[0]!.req).toEqual({
      aiLevel: 3, color: 'w', timeControl: { initialSec: 180, incrementSec: 2 }, moves: ['e2e4', 'e7e5', 'g1f3'],
      result: '0-1', endReason: 'resign', finishedAt: '2026-12-02T10:00:00.000Z',
    });
    await transferHistory();
    expect(server.calls.filter((c) => c.startsWith('PUT'))).toHaveLength(2);
    expect(status()).toBe('idle');
  });

  it('время ходов и отмены уходят с партией, испорченные — нет, но партия сохраняется', async () => {
    seed(
      entry(5, { moveTimesMs: [0, 1200, 86_400_000], takebacks: 2 }),
      entry(4, { ucis: ['e2e4'], moveTimesMs: [700], takebacks: 0 }),
      entry(3, { moveTimesMs: [1, 2], takebacks: 5000 }),
      entry(2, { moveTimesMs: [1, 2.5, 3], takebacks: -1 }),
      entry(1, { moveTimesMs: null as never, takebacks: 'x' as never }),
    );
    signIn(tokens('a'));
    await transferHistory();
    const stats = Object.fromEntries(server.saved.map((s) => [s.id, [s.req.moveTimesMs, s.req.takebacks]]));
    expect(stats).toEqual({
      [uuid(5)]: [[0, 1200, 86_400_000], 2],
      [uuid(4)]: [[700], 0],
      [uuid(3)]: [undefined, 1000],
      [uuid(2)]: [undefined, undefined],
      [uuid(1)]: [undefined, undefined],
    });
    expect(left()).toEqual([]);
  });

  it('обрыв посередине ничего не теряет, а остаток не уходит другому игроку', async () => {
    seed(entry(3), entry(2), entry(1));
    signIn(tokens('a'));
    let n = 0;
    server.intercept = () => {
      if (++n > 1) throw new TypeError('Failed to fetch');
      return null;
    };
    await transferHistory();
    expect(status()).toBe('waiting');
    expect(left()).toHaveLength(2);

    server.intercept = null;
    signIn(tokens('b'));
    await transferHistory();
    expect(server.saved.map((s) => s.player)).toEqual(['a']);
    signIn(tokens('a'));
    await transferHistory();
    expect(server.saved.map((s) => s.player)).toEqual(['a', 'a', 'a']);
    expect(left()).toEqual([]);
  });

  it('ответ потерялся: повтор уходит с тем же id, даже если id партии не UUID', async () => {
    seed(entry(1, { id: 'ai-g-abc-123' }));
    signIn(tokens('a'));
    const ids: string[] = [];
    server.intercept = (_, path) => {
      ids.push(path);
      if (ids.length === 1) throw new TypeError('Failed to fetch');
      return null;
    };
    await transferHistory();
    await transferHistory();
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
    expect(ids[0]).toMatch(/^\/games\/[0-9a-f]{8}-[0-9a-f]{4}-4/);
  });

  it('партия, доигранная без сети, уходит, когда сеть вернулась', async () => {
    signIn(tokens('a'));
    stop = watchTransfer();
    server.intercept = () => {
      throw new TypeError('Failed to fetch');
    };
    recordHistoryGame(finished(5));
    await vi.waitFor(() => expect(status()).toBe('waiting'));
    expect(left()).toHaveLength(1);

    server.intercept = null;
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(server.saved).toHaveLength(1));
    await vi.waitFor(() => expect(status()).toBe('idle'));
  });

  it('повторяет сама, не раньше, чем просит сервер', async () => {
    vi.useFakeTimers();
    seed(entry(1));
    signIn(tokens('a'));
    server.intercept = () => fail(429, 'too_many_requests', { 'Retry-After': '40' });
    await transferHistory();
    server.intercept = null;
    await vi.advanceTimersByTimeAsync(39_000);
    expect(server.saved).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(server.saved).toHaveLength(1);
  });

  it('непринятая партия остаётся в браузере и не мешает остальным', async () => {
    seed(entry(2), entry(1));
    signIn(tokens('a'));
    server.intercept = (_, path) => (path.endsWith(uuid(2)) ? fail(422, 'illegal_move') : null);
    await transferHistory();
    await transferHistory();
    expect(server.calls.filter((c) => c.startsWith('PUT'))).toHaveLength(2);
    expect(readHistory().find((e) => e.id === `ai-${uuid(2)}`)?.rejected).toBe(true);
    expect(server.saved.map((s) => s.id)).toEqual([uuid(1)]);
  });

  it('онлайн-партии не отправляются: свои убираются из браузера, чужого гостя — остаются', async () => {
    const online = (n: number) => entry(n, { id: uuid(n), mode: 'online' });
    seed(online(1), online(2));
    server.online = { a: [uuid(1)] };
    signIn(tokens('a'));
    await transferHistory();
    await transferHistory();
    expect(server.calls).toEqual([`GET /games/${uuid(1)}`, `GET /games/${uuid(2)}`]);
    expect(readHistory().map((e) => e.id)).toEqual([uuid(2)]);
  });
});

describe('запись партий', () => {
  const game = finished(1);

  it('партия с ИИ пишется от одного полухода, онлайн у гостя — от трёх', () => {
    const list = (mode: 'ai' | 'online', plies: number) => {
      localStorage.clear();
      recordHistoryGame({ ...game, mode, ucis: game.ucis.slice(0, plies) });
      return readHistory().length;
    };
    expect([0, 1, 2, 3].map((n) => list('ai', n))).toEqual([0, 1, 1, 1]);
    expect([0, 1, 2, 3].map((n) => list('online', n))).toEqual([0, 0, 0, 1]);
  });

  it('лимит гостя не вытесняет партии, ждущие отправки', () => {
    signIn(tokens('a'));
    recordHistoryGame({ ...game, id: 'ai-mine' });
    recordHistoryGame({ ...game, id: 'online', mode: 'online' }); // уже на сервере
    signIn(null);
    for (let i = 0; i < 55; i++) recordHistoryGame({ ...game, id: `ai-${i}` });
    const list = readHistory();
    expect(list).toHaveLength(51);
    expect(list.at(-1)).toMatchObject({ id: 'ai-mine', owner: 'a' });
    clearHistory();
    expect(readHistory().map((e) => e.id)).toEqual(['ai-mine']);
  });
});
