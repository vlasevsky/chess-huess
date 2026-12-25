import { beforeEach, describe, expect, it, vi } from 'vitest';

const KEY = 'chess.brains.v1';
const saved = () => JSON.parse(localStorage.getItem(KEY)!).state.balance as number;
const save = (key: string, state: object) => localStorage.setItem(key, JSON.stringify({ state, version: 1 }));
const profile = () => save('chess.profile', { displayName: 'Маг', avatar: 1 });

/** Открывает страницу заново: сторы читают localStorage с нуля, профиль — первый, как в корневой раскладке. */
async function visit() {
  vi.resetModules();
  await import('@/features/profile/profileStore');
  const { useBrainStore } = await import('./brainStore');
  await new Promise((r) => setTimeout(r));
  return useBrainStore.getState().balance;
}

beforeEach(() => localStorage.clear());

describe('стартовый баланс (CHE-242)', () => {
  it('новый игрок получает 50, и при следующем заходе у него всё те же 50', async () => {
    expect(await visit()).toBe(50);
    expect(saved()).toBe(50);
    expect(localStorage.getItem('chess.profile')).not.toBeNull();
    expect(await visit()).toBe(50);
  });

  it('прежний игрок с нетронутым и ещё не записанным стартом остаётся со 100', async () => {
    profile();
    expect(await visit()).toBe(100);
    expect(saved()).toBe(100);
    expect(await visit()).toBe(100);
  });

  it.each([0, 37, 100, 4150])('записанный баланс %i и купленные скины не меняются', async (balance) => {
    profile();
    localStorage.setItem(KEY, JSON.stringify({ state: { balance }, version: 0 }));
    save('chess.inventory', { board: 'factory', ownedBoards: ['cyan', 'factory'] });
    const inventory = localStorage.getItem('chess.inventory');
    expect(await visit()).toBe(balance);
    expect(saved()).toBe(balance);
    expect(localStorage.getItem('chess.inventory')).toBe(inventory);
  });
});

describe('учёт тестовых мозгов (CHE-261)', () => {
  const state = () => JSON.parse(localStorage.getItem(KEY)!).state;

  it('у нового игрока тестовых мозгов нет', async () => {
    await visit();
    expect(state()).toEqual({ balance: 50, startBalance: 50, testGranted: 0, testUnknown: false });
  });

  it('старая запись без учёта помечается: сколько в ней тестовых, неизвестно', async () => {
    localStorage.setItem(KEY, JSON.stringify({ state: { balance: 650 }, version: 0 }));
    expect(await visit()).toBe(650);
    const { useBrainStore } = await import('./brainStore');
    useBrainStore.getState().addBrains(5);
    expect(state()).toEqual({ balance: 655, startBalance: null, testGranted: 0, testUnknown: true });
    await visit();
    expect((await import('./brainStore')).useBrainStore.getState().testUnknown).toBe(true);
  });

  it('траты не стирают учёт выдачи', async () => {
    localStorage.setItem(KEY, JSON.stringify({ state: { balance: 350, startBalance: 50, testGranted: 300, testUnknown: false }, version: 0 }));
    await visit();
    const { useBrainStore } = await import('./brainStore');
    useBrainStore.getState().spendBrains(100);
    expect(state()).toEqual({ balance: 250, startBalance: 50, testGranted: 300, testUnknown: false });
  });
});

describe('стартовая сумма для переноса в аккаунт (CHE-261, CHE-219)', () => {
  const state = () => JSON.parse(localStorage.getItem(KEY)!).state;
  const store = async () => (await import('./brainStore')).useBrainStore.getState();

  it.each([
    ['новый игрок', false, 50],
    ['старый профиль без сохранённого баланса', true, 100],
  ])('%s: старт записан и не меняется от наград, трат и нового захода', async (_, old, start) => {
    if (old) profile();
    await visit();
    expect(state()).toEqual({ balance: start, startBalance: start, testGranted: 0, testUnknown: false });
    (await store()).addBrains(35);
    (await store()).spendBrains(20);
    expect(state()).toMatchObject({ balance: start + 15, startBalance: start });
    expect(await visit()).toBe(start + 15);
    expect((await store()).startBalance).toBe(start);
  });

  it.each([0, 50, 65, 100, 115])('баланс %i записан без старта: старт неизвестен, по сумме не угадывается', async (balance) => {
    profile();
    localStorage.setItem(KEY, JSON.stringify({ state: { balance }, version: 0 }));
    expect(await visit()).toBe(balance);
    expect((await store()).startBalance).toBeNull();
    (await store()).addBrains(5);
    expect(state()).toMatchObject({ balance: balance + 5, startBalance: null });
    await visit();
    expect((await store()).startBalance).toBeNull();
  });

  it('запись с учётом тестовых, но без старта: неизвестен только старт', async () => {
    localStorage.setItem(KEY, JSON.stringify({ state: { balance: 100, testGranted: 0, testUnknown: false }, version: 0 }));
    await visit();
    expect(await store()).toMatchObject({ balance: 100, startBalance: null, testUnknown: false });
  });

  it('вкладка перечитывает старт вместе с балансом', async () => {
    await visit();
    localStorage.setItem(KEY, JSON.stringify({ state: { balance: 130, startBalance: 100, testGranted: 0, testUnknown: false }, version: 0 }));
    window.dispatchEvent(new StorageEvent('storage', { key: KEY, newValue: localStorage.getItem(KEY) }));
    expect(await store()).toMatchObject({ balance: 130, startBalance: 100 });
  });
});
