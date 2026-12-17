import type { Game } from '@chess/contract';
import { afterEach, describe, expect, it } from 'vitest';
import { __resetServerOffset, fenTurn, noteServerNow, onlineRemaining, serverNow, timeControlText } from './clock';

const W = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
const B = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const T0 = '2026-01-01T00:00:00.000Z';
const t0 = Date.parse(T0);

const state = (over: Partial<Game>): Pick<Game, 'clock' | 'clockRunningSince' | 'currentFen'> => ({
  clock: { w: 60_000, b: 50_000 },
  clockRunningSince: T0,
  currentFen: W,
  ...over,
});

afterEach(() => __resetServerOffset());

describe('онлайн-часы', () => {
  it('сдвиг от сервера: serverNow = Date.now() + (serverNow − локальное время)', () => {
    noteServerNow('2026-01-01T00:00:05.000Z', t0);
    expect(serverNow(t0 + 1000)).toBe(t0 + 6000);
    noteServerNow(null, t0);
    noteServerNow('мусор', t0);
    expect(serverNow(t0)).toBe(t0 + 5000);
  });

  it('идут часы стороны, чей ход по FEN, от clockRunningSince', () => {
    expect(fenTurn(W)).toBe('w');
    expect(fenTurn(B)).toBe('b');
    const g = state({});
    expect(onlineRemaining(g, 'w', t0 + 15_000)).toBe(45_000);
    expect(onlineRemaining(g, 'b', t0 + 15_000)).toBe(50_000);
    expect(onlineRemaining(state({ currentFen: B }), 'b', t0 + 1000)).toBe(49_000);
  });

  it('стоят, пока clockRunningSince = null; не уходят в минус; без лимита — null', () => {
    expect(onlineRemaining(state({ clockRunningSince: null }), 'w', t0 + 99_000)).toBe(60_000);
    expect(onlineRemaining(state({}), 'w', t0 + 99_000)).toBe(0);
    expect(onlineRemaining(state({}), 'w', t0 - 5000)).toBe(60_000);
    expect(onlineRemaining(state({ clock: null, clockRunningSince: null }), 'w', t0)).toBeNull();
  });

  it('подпись контроля времени', () => {
    expect(timeControlText({ initialSec: 180, incrementSec: 2 })).toBe('3+2');
    expect(timeControlText(null)).toBe('без лимита');
  });
});
