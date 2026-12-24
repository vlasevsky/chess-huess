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
