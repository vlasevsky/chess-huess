import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AI_GAME_KEY, DEFAULT_LEVEL, isAiTurn, useAiStore } from './aiStore';
import { aiResultText } from './texts';

const store = () => useAiStore.getState();
const play = (...ucis: string[]) => ucis.forEach((u) => expect(store().move(u)).toBe(true));

/** Кратчайший пат (С. Лойд): после 10. Qe6 у чёрных нет ходов. */
const STALEMATE = 'e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6 c8e6'.split(' ');

beforeEach(() => {
  localStorage.clear();
  store().toSetup();
  store().setLevel(DEFAULT_LEVEL);
  store().setColorChoice('w');
});

describe('aiStore', () => {
  it('реванш: тот же уровень, цвет противоположный сыгранному (и при «случайно»)', () => {
    store().setLevel(4);
    store().setColorChoice('random');
    store().start(() => 0.1);
    expect(store().me).toBe('w');
    const first = store().gameId;
    store().resign();
    store().rematch();
    expect(store()).toMatchObject({ phase: 'playing', level: 4, me: 'b', moves: [], result: '*' });
    expect(store().gameId).not.toBe(first);
    expect(isAiTurn(store())).toBe(true);
    // Сохранение — с новым цветом: после перезагрузки партия та же.
    expect(JSON.parse(localStorage.getItem(AI_GAME_KEY)!)).toMatchObject({ me: 'b', level: 4 });
    store().resign();
    store().rematch();
    expect(store().me).toBe('w');
  });

  it('старт: цвет из выбора, «случайно» решает при старте', () => {
    store().setColorChoice('b');
    store().start();
    expect(store().me).toBe('b');
    expect(isAiTurn(store())).toBe(true);
    store().setColorChoice('random');
    store().start(() => 0.9);
    expect(store().me).toBe('b');
    store().start(() => 0.1);
    expect(store().me).toBe('w');
    expect(isAiTurn(store())).toBe(false);
  });

  it('мат игрока: «Победа! Мат»', () => {
    store().setColorChoice('b');
    store().start();
    play('f2f3', 'e7e5', 'g2g4', 'd8h4');
    expect(store().phase).toBe('over');
    expect(aiResultText(store().result, store().endReason, store().me)).toEqual({ title: 'Победа!', detail: 'Мат' });
    expect(localStorage.getItem(AI_GAME_KEY)).toBeNull();
  });

  it('мат игроку: «Поражение»', () => {
    store().start();
    play('f2f3', 'e7e5', 'g2g4', 'd8h4');
    expect(aiResultText(store().result, store().endReason, 'w')).toEqual({ title: 'Поражение', detail: 'Мат' });
  });

  it('пат: «Ничья»', () => {
    store().start();
    play(...STALEMATE);
    expect(store().result).toBe('1/2-1/2');
    expect(aiResultText(store().result, store().endReason, 'w')).toEqual({ title: 'Ничья', detail: 'Пат' });
  });

  it('сдача игрока: проигрыш своим цветом', () => {
    store().setColorChoice('b');
    store().start();
    store().resign();
    expect(store().result).toBe('1-0');
    expect(aiResultText(store().result, store().endReason, 'b')).toEqual({ title: 'Поражение', detail: 'Вы сдались' });
    expect(store().move('e2e4')).toBe(false);
  });

  it('незаконченная партия переживает перезагрузку, битое сохранение стирается', () => {
    store().setLevel(4);
    store().setColorChoice('b');
    store().start();
    play('e2e4', 'e7e5');
    useAiStore.setState({ phase: 'setup', moves: [], level: 1, me: 'w' });
    expect(store().restore()).toBe(true);
    expect(store()).toMatchObject({ phase: 'playing', level: 4, me: 'b' });
    expect(store().moves.map((m) => m.san)).toEqual(['e4', 'e5']);

    localStorage.setItem(AI_GAME_KEY, JSON.stringify({ v: 1, level: 9, me: 'w', moves: [] }));
    expect(store().restore()).toBe(false);
    expect(localStorage.getItem(AI_GAME_KEY)).toBeNull();
  });

  it('id партии: новый на каждую партию, переживает перезагрузку; у старого сохранения — новый (CHE-44)', () => {
    store().start();
    const first = store().gameId;
    expect(first).not.toBe('');
    play('e2e4', 'e7e5');
    useAiStore.setState({ phase: 'setup', moves: [], gameId: '' });
    expect(store().restore()).toBe(true);
    expect(store().gameId).toBe(first);
    store().start();
    expect(store().gameId).not.toBe(first);

    localStorage.setItem(AI_GAME_KEY, JSON.stringify({ v: 1, level: 2, colorChoice: 'w', me: 'w', moves: ['e2e4'] }));
    expect(store().restore()).toBe(true);
    expect(store().gameId).not.toBe('');
  });

  it('CHE-110: часы против ИИ идут после первых ходов и фиксируют проигрыш по времени', () => {
    store().setPreset('1+1');
    store().start(undefined, 1_000);
    expect(store().clock).toMatchObject({ w: 60_000, b: 60_000, runningSince: null });
    expect(store().move('e2e4', 2_000)).toBe(true);
    expect(store().move('e7e5', 3_000)).toBe(true);
    // После 2 полуходов часы белых пошли с t=3000.
    expect(store().clock?.runningSince).toBe(3_000);
    // Через 61 секунду флаг у белых (игрока).
    store().tick(65_000);
    expect(store().phase).toBe('over');
    expect(store().endReason).toBe('timeout');
    expect(aiResultText(store().result, store().endReason, 'w')).toEqual({
      title: 'Поражение',
      detail: 'У вас вышло время',
    });
    store().setPreset('none');
  });

  describe('CHE-225: время ходов', () => {
    const reload = () => {
      useAiStore.setState({ phase: 'setup', moves: [], moveTimesMs: null, turnSince: 0 });
      expect(store().restore()).toBe(true);
    };
    afterEach(() => vi.useRealTimers());

    it('каждый ход — от предыдущего; отменённые ходы и их время забываются', () => {
      store().start(undefined, 1_000);
      store().move('e2e4', 3_500);
      store().move('e7e5', 4_000);
      store().move('g1f3', 9_000);
      expect(store().moveTimesMs).toEqual([2_500, 500, 5_000]);
      expect(store().takeback(10_000)).toBe(true); // думает ИИ — уходит один полуход
      expect(store()).toMatchObject({ moveTimesMs: [2_500, 500], takebacks: 1 });
      store().move('f1c4', 10_700);
      expect(store().moveTimesMs).toEqual([2_500, 500, 700]);
    });

    it('часы устройства перевели: время остаётся в пределах контракта', () => {
      store().start(undefined, 100_000);
      store().move('e2e4', 40_000);
      store().move('e7e5', 40_000 + 3 * 86_400_000);
      expect(store().moveTimesMs).toEqual([0, 86_400_000]);
    });

    it('перезагрузка: время сохраняется, закрытая вкладка не считается', () => {
      vi.useFakeTimers({ now: 1_000 });
      store().start();
      vi.setSystemTime(3_000);
      play('e2e4', 'e7e5');
      vi.setSystemTime(7_000);
      store().saveOnLeave();
      vi.setSystemTime(9_000_000);
      reload();
      vi.setSystemTime(9_001_000);
      play('g1f3');
      expect(store().moveTimesMs).toEqual([2_000, 0, 5_000]);
    });

    it('уход со страницы не затирает партию, которую продолжили или закончили в другой вкладке', () => {
      store().start();
      play('e2e4');
      const ahead = JSON.stringify({ ...JSON.parse(localStorage.getItem(AI_GAME_KEY)!), moves: ['e2e4', 'e7e5'] });
      localStorage.setItem(AI_GAME_KEY, ahead);
      store().saveOnLeave();
      expect(localStorage.getItem(AI_GAME_KEY)).toBe(ahead);
      localStorage.removeItem(AI_GAME_KEY);
      store().saveOnLeave();
      expect(localStorage.getItem(AI_GAME_KEY)).toBeNull();
    });

    it('сохранение прежней версии или с битым временем: партия идёт, время неизвестно', () => {
      const old = { v: 1, level: 2, colorChoice: 'w', me: 'w', moves: ['e2e4', 'e7e5'] };
      for (const extra of [{}, { times: [1] }, { times: [1, -5] }, { times: 'x' }]) {
        localStorage.setItem(AI_GAME_KEY, JSON.stringify({ ...old, ...extra }));
        expect(store().restore()).toBe(true);
        play('g1f3');
        expect(store()).toMatchObject({ moveTimesMs: null, phase: 'playing' });
      }
    });
  });
});
