import { START_FEN } from '@chess/chess-core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useBrainStore } from '@/features/shop/brainStore';
import { fakeEngine, SECRET_BEST } from './fakeEngine';
import { checkKey, readCheck, setCheckEngineFactory, useMoveCheck } from './moveCheckStore';

const E4 = { fenBefore: START_FEN, uci: 'e2e4', ply: 0 };

beforeEach(() => {
  localStorage.clear();
  useBrainStore.setState({ balance: 100, shopOpen: false });
  setCheckEngineFactory(() => fakeEngine());
  useMoveCheck.getState().bind('g1');
});
afterEach(() => setCheckEngineFactory(null));

describe('useMoveCheck', () => {
  it('успех: проверка списана, в localStorage по gameId + цвет только { v, ply, cls }', async () => {
    await useMoveCheck.getState().check('w', E4);
    expect(useMoveCheck.getState().slots.w).toEqual({ checking: false, failedPly: null, result: { ply: 0, cls: 'excellent' } });
    expect(useMoveCheck.getState().slots.b.result).toBeNull();
    const raw = localStorage.getItem(checkKey('g1', 'w'))!;
    expect(JSON.parse(raw)).toEqual({ v: 1, ply: 0, cls: 'excellent' });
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

  it('повторная проверка того же хода не запускается, нового хода — списывает 1 мозг', async () => {
    await useMoveCheck.getState().check('w', E4);
    expect(useBrainStore.getState().balance).toBe(99);
    const engine = fakeEngine();
    setCheckEngineFactory(() => engine);
    await useMoveCheck.getState().check('w', E4);
    expect(engine.evaluate).not.toHaveBeenCalled();

    // Новый ход проверяется и списывает ещё 1 мозг.
    await useMoveCheck.getState().check('w', { ...E4, ply: 2 });
    expect(engine.evaluate).toHaveBeenCalled();
    expect(useBrainStore.getState().balance).toBe(98);
    expect(useMoveCheck.getState().slots.w.result?.ply).toBe(2);
  });

  it('ошибка движка: проверка не списывается, помечен полуход', async () => {
    setCheckEngineFactory(() =>
      fakeEngine(async () => {
        throw new Error('boom');
      }),
    );
    await useMoveCheck.getState().check('w', E4);
    expect(useMoveCheck.getState().slots.w).toEqual({ checking: false, failedPly: 0, result: null });
    expect(localStorage.getItem(checkKey('g1', 'w'))).toBeNull();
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
    expect(readCheck('g3', 'w')).toBeNull();
    expect(readCheck('g3', 'b')).toBeNull();
  });
});
