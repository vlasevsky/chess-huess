import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteAccount, login, logout, register } from '@/features/account/account';
import { signIn, tokens } from '@/features/history/testing';
import { api, getSession } from '@/features/online/api';
import { rehydrate } from '@/features/shop/syncTabs';
import { DEFAULT_HOME, HOME_KEY, useHome, type HomeChoice } from './homeStore';

const CHOICE: HomeChoice = { mode: 'friend', level: 4, aiColor: 'b', aiPreset: '10+0', friendColor: 'w', friendPreset: '3+2', ratedPreset: '10+0' };
const put = (state: unknown, key = HOME_KEY, version = 2) => localStorage.setItem(key, JSON.stringify({ state, version }));
const saved = (key = HOME_KEY) => JSON.parse(localStorage.getItem(key) ?? 'null')?.state ?? null;
const open = () => {
  rehydrate(useHome);
  return choice();
};
const choice = () => {
  const { set: _, ...rest } = useHome.getState();
  return rest;
};
/** Ответ сервера на вход: сессия меняется настоящим кодом, `fetch` подменён. */
const serverSignsIn = (id: string) =>
  vi.mocked(fetch).mockImplementation(() => Promise.resolve(new Response(JSON.stringify(tokens(id)))));
const LOGIN = { email: 'a@example.com', password: 'secret123' };
const enter = async (id: string) => {
  serverSignsIn(id);
  await login(LOGIN);
  expect(getSession().profile?.id).toBe(id);
};

beforeEach(() => {
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));
  logout();
  localStorage.clear();
  open();
});
afterEach(() => vi.restoreAllMocks());

describe('память настроек партии (CHE-281)', () => {
  it('первый визит — против ИИ, ничего не записано', () => {
    expect(open()).toEqual(DEFAULT_HOME);
    expect(localStorage.getItem(HOME_KEY)).toBeNull();
  });

  it('у каждого режима свой выбор, повторное открытие его возвращает', () => {
    useHome.getState().set({ friendColor: 'b', friendPreset: '1+1' });
    useHome.getState().set({ ratedPreset: '10+0' });
    useHome.getState().set({ level: 5, aiColor: 'random', aiPreset: '3+2' });
    const expected = { ...DEFAULT_HOME, friendColor: 'b', friendPreset: '1+1', ratedPreset: '10+0', level: 5, aiColor: 'random', aiPreset: '3+2' };
    expect(saved()).toEqual(expected);
    expect(open()).toEqual(expected);
  });

  it.each([
    ['mode', 'local'],
    ['level', 6],
    ['level', '3'],
    ['aiColor', 'white'],
    ['aiPreset', '7+7'],
    ['friendColor', null],
    ['friendPreset', '15+10'],
    ['friendPreset', { initialSec: 180 }],
    ['ratedPreset', '1+1'], // есть у игры с другом, но не на рейтинг
    ['ratedPreset', 'none'],
  ] as const)('недоступное %s=%j сбрасывается, остальное на месте', (field, value) => {
    put({ ...CHOICE, [field]: value });
    expect(open()).toEqual({ ...CHOICE, [field]: DEFAULT_HOME[field] });
  });

  it.each(['{', 'null', '5', '[]', '{"state":null,"version":2}', '{"state":"x","version":2}', '{"version":2}'])('битая запись %s — выбор по умолчанию', (raw) => {
    localStorage.setItem(HOME_KEY, raw);
    expect(open()).toEqual(DEFAULT_HOME);
  });

  it('запись прежней версии без времени против ИИ читается', () => {
    const { aiPreset: _, ...old } = CHOICE;
    put(old);
    expect(open()).toEqual({ ...CHOICE, aiPreset: 'none' });
  });

  it('хранилище закрыто: выбор живёт до перезагрузки, ошибок нет', () => {
    const closed = () => {
      throw new DOMException('closed', 'SecurityError');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(closed);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(closed);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(closed);
    useHome.getState().set({ level: 3 });
    expect(open().level).toBe(3);
    vi.restoreAllMocks();
    useHome.getState().set({ level: 1 });
  });
});

describe('вход, выход и смена аккаунта (CHE-281)', () => {
  it('новый аккаунт получает выбор гостя, рейтинговый режим остаётся выбранным (CHE-244)', async () => {
    useHome.getState().set({ mode: 'rated', level: 4 });
    serverSignsIn('a');
    await register({ ...LOGIN, username: 'sova' });
    expect(choice()).toEqual({ ...DEFAULT_HOME, mode: 'rated', level: 4 });
    expect(saved('chess.home.a')).toMatchObject({ mode: 'rated', level: 4 });
    expect(saved()).toBeNull();
  });

  it('выход: новый гость начинает с обычных настроек, аккаунт потом получает свои обратно', async () => {
    await enter('a');
    useHome.getState().set(CHOICE);
    logout();
    expect(choice()).toEqual(DEFAULT_HOME);
    expect(open()).toEqual(DEFAULT_HOME);
    await enter('a');
    expect(choice()).toEqual(CHOICE);
  });

  it('другой аккаунт не видит чужого выбора', async () => {
    await enter('a');
    useHome.getState().set(CHOICE);
    logout();
    await enter('b');
    expect(choice()).toEqual(DEFAULT_HOME);
    useHome.getState().set({ level: 2 });
    logout();
    await enter('a');
    expect(choice()).toEqual(CHOICE);
  });

  it('у аккаунта есть свой выбор: гостевой его не меняет, но вход из рейтинговой игры оставляет её выбранной', async () => {
    put(CHOICE, 'chess.home.a');
    useHome.getState().set({ mode: 'rated', level: 2, friendPreset: '1+1' });
    await enter('a');
    expect(choice()).toEqual({ ...CHOICE, mode: 'rated' });
    expect(saved()).toBeNull();
  });

  it('запись, сделанная до обновления сайта, остаётся у вошедшего аккаунта, а не у гостя', () => {
    put(CHOICE);
    signIn(tokens('a'));
    expect(open()).toEqual(CHOICE);
    logout();
    expect(choice()).toEqual(DEFAULT_HOME);
  });

  it('сессия истекла: выбор на месте; «Играть гостем» его убирает', async () => {
    await enter('a');
    useHome.getState().set(CHOICE);
    vi.mocked(fetch).mockImplementation((url) => {
      const code = String(url).endsWith('/auth/refresh') ? 'invalid_token' : 'unauthorized';
      return Promise.resolve(new Response(JSON.stringify({ error: { code, message: '' } }), { status: 401 }));
    });
    await expect(api.fetchMe()).rejects.toMatchObject({ code: 'session_expired' });
    expect(getSession().status).toBe('expired');
    expect(open()).toEqual(CHOICE);
    logout();
    expect(choice()).toEqual(DEFAULT_HOME);
  });

  it('вход и выход в соседней вкладке', async () => {
    put(CHOICE, 'chess.home.a');
    signIn(tokens('a'));
    expect(choice()).toEqual(CHOICE);
    localStorage.removeItem('chess.auth');
    window.dispatchEvent(new StorageEvent('storage', { key: 'chess.auth' }));
    expect(choice()).toEqual(DEFAULT_HOME);
  });

  it('удаление аккаунта стирает его выбор', async () => {
    await enter('a');
    useHome.getState().set(CHOICE);
    vi.spyOn(api, 'me').mockResolvedValue(tokens('a').profile);
    vi.spyOn(api, 'deleteMe').mockResolvedValue(null);
    await deleteAccount(() => {});
    expect(saved('chess.home.a')).toBeNull();
    expect(choice()).toEqual(DEFAULT_HOME);
  });
});
