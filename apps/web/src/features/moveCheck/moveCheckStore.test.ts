import { START_FEN } from '@chess/chess-core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useBrainStore } from '@/features/shop/brainStore';
import { fakeEngine, SECRET_BEST } from './fakeEngine';
import { checkKey, checkPrice, moveKey, readChecks, setCheckEngineFactory, useMoveCheck } from './moveCheckStore';

const E4 = { fenBefore: START_FEN, uci: 'e2e4', ply: 0 };
const E4_KEY = moveKey(START_FEN, 'e2e4');
const slot = (color: 'w' | 'b' = 'w') => useMoveCheck.getState().slots[color];
const balance = () => useBrainStore.getState().balance;
/** Проверить `n` разных ходов белых подряд, начиная с полухода `from`. */
const checkMany = async (n: number, from = 0) => {
  for (let i = 0; i < n; i++) await useMoveCheck.getState().check('w', { ...E4, ply: from + i * 2 });
};

beforeEach(() => {
  localStorage.clear();
  useBrainStore.setState({ balance: 100, shopOpen: false });
  setCheckEngineFactory(() => fakeEngine());
  useMoveCheck.getState().bind('g1');
});
afterEach(() => setCheckEngineFactory(null));

describe('useMoveCheck', () => {
  it('успех: проверка списана, в localStorage по gameId + цвет только ходы и классы', async () => {
    await useMoveCheck.getState().check('w', E4);
    expect(slot()).toEqual({
      checking: false,
      failedPly: null,
      result: { ply: 0, cls: 'excellent' },
      checks: [{ ply: 0, cls: 'excellent', move: E4_KEY }],
    });
    expect(useMoveCheck.getState().slots.b.result).toBeNull();
    const raw = localStorage.getItem(checkKey('g1', 'w'))!;
    expect(JSON.parse(raw)).toEqual({
      v: 1,
      ply: 0,
      cls: 'excellent',
      all: [{ ply: 0, cls: 'excellent', move: E4_KEY }],
    });
    expect(localStorage.getItem(checkKey('g1', 'b'))).toBeNull();
    for (let i = 0; i < localStorage.length; i++) {
      const v = localStorage.getItem(localStorage.key(i)!)!;
      expect(v).not.toContain(SECRET_BEST.uci);
      expect(v).not.toContain(SECRET_BEST.san);
    }
  });

  it('пока идёт проверка — «checking», вторая не запускается', async () => {
    const p = useMoveCheck.getState().check('w', E4);
    expect(useMoveCheck.getState().slots.w.checking).toBe(true);
    await useMoveCheck.getState().check('w', E4);
    await p;
    expect(useMoveCheck.getState().slots.w.checking).toBe(false);
  });

  it('первая проверка бесплатная, того же хода — не запускается, нового хода — 1 мозг', async () => {
    await useMoveCheck.getState().check('w', E4);
    expect(balance()).toBe(100);
    const engine = fakeEngine();
    setCheckEngineFactory(() => engine);
    await useMoveCheck.getState().check('w', E4);
    expect(engine.evaluate).not.toHaveBeenCalled();

    // Новый ход проверяется уже за 1 мозг.
    await useMoveCheck.getState().check('w', { ...E4, ply: 2 });
    expect(engine.evaluate).toHaveBeenCalled();
    expect(balance()).toBe(99);
    expect(useMoveCheck.getState().slots.w.result?.ply).toBe(2);
  });

  it('ошибка движка: проверка не списывается и не сдвигает цену, помечен полуход', async () => {
    await checkMany(2, 2); // бесплатная и за 1 — следующая стоит 3
    setCheckEngineFactory(() =>
      fakeEngine(async () => {
        throw new Error('boom');
      }),
    );
    await useMoveCheck.getState().check('w', E4);
    expect(slot()).toMatchObject({ checking: false, failedPly: 0 });
    expect(slot().checks).toHaveLength(2);
    expect(readChecks('g1', 'w')).toHaveLength(2);
    expect(balance()).toBe(99);
    setCheckEngineFactory(() => fakeEngine());
    await useMoveCheck.getState().check('w', E4);
    expect(balance()).toBe(96);
  });

  it('после перезагрузки (bind) использованная проверка читается из localStorage', async () => {
    await useMoveCheck.getState().check('b', { fenBefore: START_FEN.replace(' w ', ' b '), uci: 'e7e5', ply: 1 });
    useMoveCheck.getState().bind(null);
    expect(useMoveCheck.getState().slots.b.result).toBeNull();
    useMoveCheck.getState().bind('g1');
    expect(useMoveCheck.getState().slots.b.result).toEqual({ ply: 1, cls: expect.any(String) });
    // Другая партия — свои счётчики.
    useMoveCheck.getState().bind('g2');
    expect(useMoveCheck.getState().slots.b.result).toBeNull();
  });

  it('партию сменили, пока считали, — результат не записывается в новую', async () => {
    const p = useMoveCheck.getState().check('w', E4);
    useMoveCheck.getState().bind('g2');
    await p;
    expect(useMoveCheck.getState().slots.w.result).toBeNull();
    expect(localStorage.getItem(checkKey('g2', 'w'))).toBeNull();
  });

  it('битые записи в localStorage игнорируются', () => {
    localStorage.setItem(checkKey('g3', 'w'), '{"v":1,"ply":-1,"cls":"good"}');
    localStorage.setItem(checkKey('g3', 'b'), '{"v":1,"ply":3,"cls":"wat"}');
    expect(readChecks('g3', 'w')).toEqual([]);
    expect(readChecks('g3', 'b')).toEqual([]);
  });

  it('цена: бесплатно, 1, 3, 5, 7, дальше всегда 10', async () => {
    expect(Array.from({ length: 9 }, (_, i) => checkPrice(i))).toEqual([0, 1, 3, 5, 7, 10, 10, 10, 10]);
    const spent: number[] = [];
    for (let i = 0; i < 8; i++) {
      const before = balance();
      await checkMany(1, i * 2);
      spent.push(before - balance());
    }
    expect(spent).toEqual([0, 1, 3, 5, 7, 10, 10, 10]);
  });

  it('счёт свой у каждого цвета и каждой партии и переживает перезагрузку', async () => {
    await checkMany(3); // 0 + 1 + 3
    expect(balance()).toBe(96);
    await useMoveCheck.getState().check('b', { ...E4, ply: 1 });
    expect(balance()).toBe(96);
    useMoveCheck.getState().bind('g2');
    await checkMany(1);
    expect(balance()).toBe(96);
    useMoveCheck.getState().bind('g1');
    expect(slot().checks).toHaveLength(3);
    await checkMany(1, 6);
    expect(balance()).toBe(91);
  });

  it('запись до CHE-182 читается: ход уже проверен, следующий стоит 1 мозг', async () => {
    localStorage.setItem(checkKey('old', 'w'), JSON.stringify({ v: 1, ply: 0, cls: 'good' }));
    useMoveCheck.getState().bind('old');
    useMoveCheck.getState().setLine([E4_KEY]);
    expect(slot().result).toEqual({ ply: 0, cls: 'good' });
    await useMoveCheck.getState().check('w', E4);
    expect(balance()).toBe(100);
    await checkMany(1, 2);
    expect(balance()).toBe(99);
    expect(readChecks('old', 'w').map((c) => c.ply)).toEqual([0, 2]);
  });

  it('с нулём мозгов доступна только бесплатная; без мозгов на цену проверка не запускается', async () => {
    useBrainStore.setState({ balance: 0 });
    await checkMany(2);
    expect(slot().checks).toHaveLength(1);
    useBrainStore.setState({ balance: 3 });
    await checkMany(2, 2); // 1, потом нужно 3, а осталось 2
    expect(slot().checks).toHaveLength(2);
    expect(balance()).toBe(2);
  });

  it('мозги потратили, пока считали, — баланс не трогаем, проверка не засчитана', async () => {
    await checkMany(1);
    const p = checkMany(1, 2);
    useBrainStore.setState({ balance: 0 });
    await p;
    expect(balance()).toBe(0);
    expect(slot()).toMatchObject({ checking: false, failedPly: null, result: { ply: 0 } });
    expect(slot().checks).toHaveLength(1);
  });

  it('тот же ход проверили в другой вкладке, пока считали, — второй раз не списываем (CHE-265)', async () => {
    await checkMany(1);
    const p = checkMany(1, 2);
    const all = [...slot().checks, { ply: 2, cls: 'good' as const, move: E4_KEY }];
    localStorage.setItem(checkKey('g1', 'w'), JSON.stringify({ v: 1, ply: 2, cls: 'good', all }));
    await p;
    expect(balance()).toBe(100);
    expect(slot()).toMatchObject({ checking: false, result: { ply: 2, cls: 'good' } });
    expect(readChecks('g1', 'w')).toHaveLength(2);
  });

  it('отмена хода: счёт не сбрасывается, прежний ход не платный, другой ход на том же месте не проверен', async () => {
    const D4 = { fenBefore: START_FEN, uci: 'd2d4', ply: 0 };
    useMoveCheck.getState().setLine([E4_KEY]);
    await useMoveCheck.getState().check('w', E4);
    useMoveCheck.getState().setLine([]);
    expect(slot().result).toBeNull();
    useMoveCheck.getState().setLine([moveKey(START_FEN, 'd2d4')]);
    expect(slot().result).toBeNull();
    await useMoveCheck.getState().check('w', D4);
    expect(balance()).toBe(99);
    // Вернулся к первому ходу: оценка на месте, второй раз не платим.
    useMoveCheck.getState().setLine([E4_KEY]);
    expect(slot().result?.ply).toBe(0);
    await useMoveCheck.getState().check('w', E4);
    expect(balance()).toBe(99);
    expect(slot().checks).toHaveLength(2);
  });

  it('проверка в другой вкладке той же партии сдвигает цену и здесь', () => {
    const key = checkKey('g1', 'w');
    localStorage.setItem(key, JSON.stringify({ v: 1, ply: 0, cls: 'good', all: [{ ply: 0, cls: 'good', move: E4_KEY }] }));
    window.dispatchEvent(new StorageEvent('storage', { key, newValue: localStorage.getItem(key) }));
    expect(slot().checks).toHaveLength(1);
    expect(slot().result).toEqual({ ply: 0, cls: 'good' });
  });
});
