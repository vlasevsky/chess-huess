// @vitest-environment node
// CHE-251: победа над ИИ засчитывает ежедневную задачу и без localStorage. Ходы заданы, исход не случайный.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryStorage } from '@/test/memoryStorage';

/** «Дурацкий мат»: выигрывают чёрные. */
const FOOLS_MATE = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];

/** Сторы создаются заново: zustand решает, сохранять ли их, один раз при загрузке модуля. */
async function winAsBlack() {
  const { useAiStore } = await import('./aiStore');
  const { useQuestsStore, QUESTS_KEY } = await import('@/features/dailyQuests/questsStore');
  const { START_BRAINS, useBrainStore } = await import('@/features/shop/brainStore');
  const ai = useAiStore.getState();
  ai.setColorChoice('b');
  ai.start();
  for (const uci of FOOLS_MATE) expect(ai.move(uci)).toBe(true);
  expect(useAiStore.getState()).toMatchObject({ phase: 'over', result: '0-1', endReason: 'checkmate' });
  expect(useQuestsStore.getState().done).toEqual(['win']);
  expect(useQuestsStore.getState().claim('win')).toBe(5);
  expect(useBrainStore.getState().balance).toBe(START_BRAINS + 5);
  return QUESTS_KEY;
}

const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

beforeEach(() => {
  vi.resetModules();
  // В новых версиях Node localStorage может быть: каждый тест задаёт его сам.
  Reflect.deleteProperty(globalThis, 'localStorage');
  // Без хранилища zustand предупреждает о каждой записи.
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(globalThis, 'localStorage');
  if (original) Object.defineProperty(globalThis, 'localStorage', original);
});

describe('Победа над ИИ в Node', () => {
  it('без localStorage: задача засчитана в памяти, ошибки нет', async () => {
    expect(typeof localStorage).toBe('undefined');
    await winAsBlack();
  });

  it('localStorage закрыт браузером: то же самое', async () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get: () => {
        throw new DOMException('Access is denied', 'SecurityError');
      },
    });
    await winAsBlack();
  });

  it('с localStorage: задача засчитана и записана', async () => {
    const storage = memoryStorage();
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
    const key = await winAsBlack();
    expect(JSON.parse(storage.getItem(key)!)).toMatchObject({ state: { done: ['win'], claimed: ['win'] } });
  });
});
