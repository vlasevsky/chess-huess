import { beforeEach, describe, expect, it } from 'vitest';
import { LOCAL_GAME_KEY, useLocalStore } from './localStore';
import { localResultText } from './texts';

const store = () => useLocalStore.getState();

function play(ucis: string[], now = 0) {
  for (const u of ucis) expect(store().move(u, now), u).toBe(true);
}

const FOOLS_MATE = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];
// Самый быстрый известный пат (С. Лойд).
const STALEMATE = [
  'e2e3', 'a7a5', 'd1h5', 'a8a6', 'h5a5', 'h7h5', 'h2h4', 'a6h6', 'a5c7', 'f7f6',
  'c7d7', 'e8f7', 'd7b7', 'd8d3', 'b7b8', 'd3h7', 'b8c8', 'f7g6', 'c8e6',
];
const SHUFFLE = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];

beforeEach(() => {
  localStorage.clear();
  store().toSetup();
  store().setPreset('5+0');
});

describe('исходы партии «Вдвоём»', () => {
  it('мат', () => {
    store().start('none');
    play(FOOLS_MATE);
    expect(store()).toMatchObject({ phase: 'over', result: '0-1', endReason: 'checkmate' });
    expect(localResultText(store().result, store().endReason)).toBe('Победа чёрных — мат');
    expect(store().move('a2a3')).toBe(false);
  });

  it('пат', () => {
    store().start('none');
    play(STALEMATE);
    expect(store()).toMatchObject({ phase: 'over', result: '1/2-1/2', endReason: 'stalemate' });
    expect(localResultText(store().result, store().endReason)).toBe('Ничья — пат');
  });

  it('троекратное повторение завершает партию само', () => {
    store().start('none');
    play([...SHUFFLE, ...SHUFFLE]);
    expect(store()).toMatchObject({ phase: 'over', result: '1/2-1/2', endReason: 'threefold' });
  });

  it('сдаётся сторона, чей ход', () => {
    store().start('3+2');
    store().resign(0);
    expect(store()).toMatchObject({ phase: 'over', result: '0-1', endReason: 'resign' });
    expect(localResultText(store().result, store().endReason)).toBe('Белые сдались');

    store().start('3+2');
    play(['e2e4']);
    store().resign(0);
    expect(store()).toMatchObject({ result: '1-0', endReason: 'resign' });
    expect(localResultText(store().result, store().endReason)).toBe('Чёрные сдались');
  });

  it('ничья по согласию', () => {
    store().start('5+0');
    play(['e2e4', 'e7e5']);
    store().agreeDraw(1000);
    expect(store()).toMatchObject({ phase: 'over', result: '1/2-1/2', endReason: 'agreement' });
    expect(localResultText(store().result, store().endReason)).toBe('Ничья по согласию');
  });

  it('время: флаг у белых — победа чёрных, часы стоят', () => {
    store().start('1+1', 0);
    play(['e2e4'], 10_000);
    play(['e7e5'], 20_000); // пошли часы белых: 61 с
    store().tick(80_000);
    expect(store().phase).toBe('playing');
    store().tick(81_000);
    expect(store()).toMatchObject({ phase: 'over', result: '0-1', endReason: 'timeout', flaggedSide: 'w' });
    expect(store().clock).toEqual({ w: 0, b: 61_000, runningSince: null });
    expect(localResultText(store().result, store().endReason)).toBe('Победа чёрных — время');
  });

  it('ход после истечения времени не проходит, партия кончается по времени', () => {
    store().start('1+1', 0);
    play(['e2e4', 'e7e5'], 0);
    expect(store().move('g1f3', 61_001)).toBe(false);
    expect(store()).toMatchObject({ phase: 'over', endReason: 'timeout', result: '0-1' });
    expect(store().moves).toHaveLength(2);
  });

  it('без лимита часов нет и флага не бывает', () => {
    store().start('none', 0);
    play(['e2e4', 'e7e5'], 0);
    store().tick(1e12);
    expect(store().clock).toBeNull();
    expect(store().phase).toBe('playing');
  });
});

describe('сохранение в localStorage', () => {
  it('партия восстанавливается после перезагрузки, время закрытой вкладки не списывается', () => {
    store().start('3+2', 0);
    play(['e2e4'], 5_000);
    play(['e7e5'], 10_000); // белые 182 с, чёрные 182 с, идут часы белых
    store().save(40_000); // белые думали 30 с
    const saved = JSON.parse(localStorage.getItem(LOCAL_GAME_KEY)!);
    const id = store().gameId;
    expect(id).not.toBe('');
    expect(saved).toEqual({ v: 1, preset: '3+2', moves: ['e2e4', 'e7e5'], clock: { w: 152_000, b: 182_000, running: true }, id });

    store().toSetup();
    localStorage.setItem(LOCAL_GAME_KEY, JSON.stringify(saved));
    expect(store().restore(1_000_000)).toBe(true);
    // id партии переживает перезагрузку: на нём держатся счётчики «Проверки хода» (CHE-44).
    expect(store()).toMatchObject({ phase: 'playing', preset: '3+2', gameId: id });
    expect(store().moves.map((m) => m.san)).toEqual(['e4', 'e5']);
    expect(store().clock).toEqual({ w: 152_000, b: 182_000, runningSince: 1_000_000 });
  });

  it('конец партии стирает сохранение; битое сохранение игнорируется', () => {
    store().start('none');
    expect(localStorage.getItem(LOCAL_GAME_KEY)).not.toBeNull();
    store().resign();
    expect(localStorage.getItem(LOCAL_GAME_KEY)).toBeNull();

    store().toSetup();
    localStorage.setItem(LOCAL_GAME_KEY, JSON.stringify({ v: 1, preset: '3+2', moves: ['e2e5'], clock: null }));
    expect(store().restore()).toBe(false);
    expect(store().phase).toBe('setup');
    expect(localStorage.getItem(LOCAL_GAME_KEY)).toBeNull();
  });

  it('«Реванш» с тем же таймером, «Новая партия» — на экран настройки', () => {
    store().start('10+0', 0);
    const first = store().gameId;
    store().resign(0);
    store().rematch(0);
    expect(store().gameId).not.toBe(first);
    expect(store()).toMatchObject({ phase: 'playing', preset: '10+0', moves: [] });
    expect(store().clock).toEqual({ w: 600_000, b: 600_000, runningSince: null });
    store().resign(0);
    store().toSetup();
    expect(store()).toMatchObject({ phase: 'setup', preset: '10+0' });
  });

  it('CHE-106: отмена хода откатывает 1 полуход, сохраняет gameId и считает takebacks', () => {
    store().start('5+0', 0);
    const id = store().gameId;
    expect(store().takeback(0)).toBe(false);
    store().move('e2e4', 1000);
    store().move('e7e5', 2000);
    expect(store().takeback(3000)).toBe(true);
    expect(store().moves.map((m) => m.uci)).toEqual(['e2e4']);
    expect(store().takebacks).toBe(1);
    expect(store().gameId).toBe(id);
  });
});

describe('localResultText', () => {
  it('ничья по времени при недостатке материала', () => {
    expect(localResultText('1/2-1/2', 'timeout', 'w')).toBe('Ничья — время, у чёрных не хватает фигур для мата');
    expect(localResultText('1-0', 'timeout')).toBe('Победа белых — время');
    expect(localResultText('1/2-1/2', 'fifty_moves')).toBe('Ничья — правило 50 ходов');
  });
});
