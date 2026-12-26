import type { PlayerEvent, SearchState } from '@chess/contract';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ config: vi.fn(), search: vi.fn(), startSearch: vi.fn(), cancelSearch: vi.fn() }));
const online = vi.hoisted(() => ({ phase: 'loading' }));
class Fail extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}
vi.mock('@/features/online/api', () => ({ api, errorCode: (e: unknown) => (e as Fail).code ?? 'network' }));
vi.mock('@/features/online/onlineStore', () => ({ useOnlineStore: { getState: () => online } }));

import { startRated, useRated } from './ratedStore';

const FIVE = { initialSec: 300, incrementSec: 0 };
const NONE: SearchState = { search: null, gameId: null };
const SEARCHING: SearchState = { search: { timeControl: FIVE, startedAt: '2026-12-22T10:00:00.000Z' }, gameId: null };
const store = () => useRated.getState();
const event = (e: { type: 'search_changed' } | { type: 'match_found'; gameId: string }) =>
  store().handleEvent({ ...e, serverNow: '2026-12-22T10:00:01.000Z' } as PlayerEvent);
const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};
const visible = (state: 'visible' | 'hidden') =>
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });

beforeEach(() => {
  localStorage.clear();
  for (const f of Object.values(api)) f.mockReset();
  online.phase = 'loading';
  visible('visible');
  useRated.setState({ enabled: false, config: 'loading' });
  startRated('me');
});

describe('Поиск соперника', () => {
  it('соперник найден: видимая вкладка открывает партию, скрытая предлагает кнопку', async () => {
    api.startSearch.mockResolvedValue(SEARCHING);
    await store().start(FIVE);
    expect(store().search).toEqual(SEARCHING.search);
    event({ type: 'match_found', gameId: 'g1' });
    expect(store()).toMatchObject({ search: null, gameId: 'g1', openGame: 'g1' });
    store().gameOpened();
    store().forgetGame('g1');
    expect(store()).toMatchObject({ gameId: null, openGame: null });

    await store().start(FIVE);
    visible('hidden');
    event({ type: 'match_found', gameId: 'g2' });
    expect(store()).toMatchObject({ gameId: 'g2', openGame: null });
  });

  it('пропущенное событие догоняет GET; без своего поиска партия сама не открывается', async () => {
    api.search.mockResolvedValue({ search: null, gameId: 'g1' });
    await store().refresh();
    expect(store()).toMatchObject({ gameId: 'g1', openGame: null });

    startRated('me');
    api.startSearch.mockResolvedValue(SEARCHING);
    await store().start(FIVE);
    await store().refresh();
    expect(store().openGame).toBe('g1');
  });

  it('поиск из соседней вкладки виден здесь; снятый сервером отличается от отменённого', async () => {
    api.search.mockResolvedValueOnce(SEARCHING);
    event({ type: 'search_changed' });
    await flush();
    expect(store().search).not.toBeNull();
    api.search.mockResolvedValueOnce(NONE);
    event({ type: 'search_changed' });
    await flush();
    expect(store()).toMatchObject({ search: null, interrupted: true });

    api.startSearch.mockResolvedValue(SEARCHING);
    api.cancelSearch.mockResolvedValue(NONE);
    await store().start(FIVE);
    expect(store().interrupted).toBe(false);
    await store().cancel();
    expect(store()).toMatchObject({ search: null, interrupted: false });
  });

  it('ответ GET, начатый до отмены, поиск не возвращает', async () => {
    api.startSearch.mockResolvedValue(SEARCHING);
    await store().start(FIVE);
    let answer!: (s: SearchState) => void;
    api.search.mockReturnValueOnce(new Promise((r) => (answer = r))).mockResolvedValue(NONE);
    void store().refresh();
    api.cancelSearch.mockResolvedValue(NONE);
    await store().cancel();
    answer(SEARCHING);
    await flush();
    expect(store().search).toBeNull();
  });

  it('отмена опоздала: партия сама не открывается, зовём кнопкой (CHE-266)', async () => {
    api.startSearch.mockResolvedValue(SEARCHING);
    await store().start(FIVE);
    api.cancelSearch.mockResolvedValue({ search: null, gameId: 'g1' });
    await store().cancel();
    expect(store()).toMatchObject({ search: null, gameId: 'g1', openGame: null, foundLate: true, cancelWanted: false });
    // Сверка каждые 10 с объяснение не стирает.
    api.search.mockResolvedValue({ search: null, gameId: 'g1' });
    await store().refresh();
    expect(store()).toMatchObject({ gameId: 'g1', openGame: null, foundLate: true });
    store().forgetGame('g1');
    expect(store()).toMatchObject({ gameId: null, foundLate: false });
  });

  it('соперник нашёлся, пока отмена летит: на другой экран не переводим', async () => {
    api.startSearch.mockResolvedValue(SEARCHING);
    await store().start(FIVE);
    let answer!: (s: SearchState) => void;
    api.cancelSearch.mockReturnValue(new Promise((r) => (answer = r)));
    const cancelled = store().cancel();
    expect(store()).toMatchObject({ busy: true, cancelWanted: true });
    event({ type: 'match_found', gameId: 'g1' });
    answer({ search: null, gameId: 'g1' });
    await cancelled;
    expect(store()).toMatchObject({ gameId: 'g1', openGame: null, foundLate: true });
  });

  it('отмена без связи: поиск на месте, вернулась связь — отменяем сами и о сбое не пишем', async () => {
    api.startSearch.mockResolvedValue(SEARCHING);
    await store().start(FIVE);
    api.cancelSearch.mockRejectedValueOnce(new Error('сеть'));
    await store().cancel();
    expect(store()).toMatchObject({ search: SEARCHING.search, cancelWanted: true, error: expect.stringContaining('не подтвердил отмену') });
    localStorage.clear(); // прошло больше 10 с
    api.cancelSearch.mockResolvedValue(NONE);
    await store().refresh();
    expect(api.cancelSearch).toHaveBeenCalledTimes(2);
    expect(api.search).not.toHaveBeenCalled();
    expect(store()).toMatchObject({ search: null, cancelWanted: false, interrupted: false, error: null });
  });

  it('сервер отказал в отмене — сами не повторяем', async () => {
    api.startSearch.mockResolvedValue(SEARCHING);
    await store().start(FIVE);
    api.cancelSearch.mockRejectedValue(new Fail('internal'));
    await store().cancel();
    expect(store()).toMatchObject({ cancelWanted: false, error: expect.stringContaining('Попробуйте ещё раз') });
    api.search.mockResolvedValue(SEARCHING);
    await store().refresh();
    expect(api.cancelSearch).toHaveBeenCalledTimes(1);
  });

  it('ответ о начале поиска пропал, а поиск идёт: ошибка сменяется поиском', async () => {
    api.startSearch.mockRejectedValue(new Error('сеть'));
    api.search.mockResolvedValue(SEARCHING);
    await store().start(FIVE);
    await flush();
    expect(store()).toMatchObject({ search: SEARCHING.search, error: null, busy: false });
    expect(api.startSearch).toHaveBeenCalledTimes(1);
  });

  it('повтор, пока ответ не пришёл, второй операции не начинает', async () => {
    let answer!: (s: SearchState) => void;
    api.startSearch.mockReturnValue(new Promise((r) => (answer = r)));
    const first = store().start(FIVE);
    await store().start(FIVE);
    answer(SEARCHING);
    await first;
    expect(api.startSearch).toHaveBeenCalledTimes(1);
  });

  it('поиск не начался: текст ошибки; режим выключили — карточка исчезает', async () => {
    api.startSearch.mockRejectedValueOnce(new Error('сеть')).mockRejectedValueOnce(new Fail('rated_disabled'));
    useRated.setState({ enabled: true });
    await store().start(FIVE);
    expect(store()).toMatchObject({ enabled: true, busy: false, error: expect.stringContaining('Сервер недоступен') });
    await store().start(FIVE);
    expect(store().enabled).toBe(false);
  });

  it.each(['forbidden', 'invalid_params', 'too_many_requests', 'conflict', 'internal_error'])('%s: текст по-русски, а не ответ сервера (CHE-276)', async (code) => {
    api.startSearch.mockRejectedValueOnce(Object.assign(new Fail(code), { message: 'Rated games need an account' }));
    await store().start(FIVE);
    expect(store().error).toMatch(/^[А-ЯЁа-яё ,.-]+$/);
  });

  it('конфиг: нет связи — верим прошлому ответу, старый сервер — режима нет', async () => {
    api.config.mockResolvedValueOnce({ rated: true });
    await store().loadConfig();
    expect(store().enabled).toBe(true);
    api.config.mockRejectedValueOnce(new Error('сеть'));
    await store().loadConfig();
    expect(store().enabled).toBe(true);
    api.config.mockRejectedValueOnce(new Fail('not_found'));
    await store().loadConfig();
    expect(store().enabled).toBe(false);
  });

  it('первый заход: ждём, нет связи, есть ответ — разные состояния; прошлый ответ ждать не заставляет (CHE-266)', async () => {
    expect(store().config).toBe('loading');
    api.config.mockRejectedValueOnce(new Error('сеть'));
    await store().loadConfig();
    expect(store()).toMatchObject({ enabled: false, config: 'offline' });
    api.config.mockResolvedValueOnce({ rated: false });
    await store().loadConfig();
    expect(store()).toMatchObject({ enabled: false, config: 'ready' });

    useRated.setState({ config: 'loading' });
    api.config.mockReturnValueOnce(new Promise(() => {}));
    void store().loadConfig();
    expect(store()).toMatchObject({ enabled: false, config: 'ready' });
  });

  it('правило окна — последнее, что сказал сервер; старый сервер его не отдаёт', async () => {
    const rule = { start: 80, step: 40, everyMs: 1_500, max: 210 };
    api.config.mockResolvedValueOnce({ rated: true, searchWindow: rule });
    await store().loadConfig();
    expect(store().searchWindow).toEqual(rule);
    api.config.mockRejectedValueOnce(new Error('сеть'));
    await store().loadConfig();
    expect(store().searchWindow).toEqual(rule);
    api.config.mockResolvedValueOnce({ rated: true });
    await store().loadConfig();
    expect(store()).toMatchObject({ enabled: true, searchWindow: null });
  });
});
