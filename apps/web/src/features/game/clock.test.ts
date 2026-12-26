import { describe, expect, it } from 'vitest';
import {
  afterMove,
  canMate,
  DEFAULT_PRESET,
  flagged,
  flagResult,
  formatClock,
  PRESETS,
  presetById,
  remaining,
  startClock,
  stopClock,
  timeControlNote,
  type Clock,
} from './clock';

const TC = { initialSec: 180, incrementSec: 2 };

describe('пресеты', () => {
  it('1+1, 3+2, 5+0, 10+0 и «Без лимита», по умолчанию 5+0', () => {
    expect(PRESETS.map((p) => p.label)).toEqual(['1+1', '3+2', '5+0', '10+0', 'Без лимита']);
    expect(presetById(DEFAULT_PRESET)?.timeControl).toEqual({ initialSec: 300, incrementSec: 0 });
    expect(presetById('none')?.timeControl).toBeNull();
    expect(startClock(null)).toBeNull();
  });
});

describe('контроль словами (CHE-281)', () => {
  const note = (id: string) => timeControlNote(presetById(id)!.timeControl).replace(/\u00a0/g, ' ');
  it.each([
    ['1+1', '1 минута каждому, за ход добавляется 1 секунда'],
    ['3+2', '3 минуты каждому, за ход добавляется 2 секунды'],
    ['5+0', '5 минут каждому, без прибавки за ход'],
    ['10+0', '10 минут каждому, без прибавки за ход'],
    ['none', 'Время не ограничено ни на партию, ни на ход'],
  ])('%s', (id, text) => expect(note(id)).toBe(text));
});

describe('часы', () => {
  it('до первого хода каждой стороны часы стоят', () => {
    let c = startClock(TC)!;
    expect(c).toEqual({ w: 180_000, b: 180_000, runningSince: null });
    expect(flagged(c, 'w', 10_000_000)).toBe(false);
    c = afterMove(c, TC, 'w', 1, 50_000); // белые думали 50 с — не списано
    expect(c).toEqual({ w: 182_000, b: 180_000, runningSince: null });
    expect(remaining(c, 'b', 'b', 999_000)).toBe(180_000);
    c = afterMove(c, TC, 'b', 2, 60_000); // первый ход чёрных — пошли часы белых
    expect(c).toEqual({ w: 182_000, b: 182_000, runningSince: 60_000 });
  });

  it('идут часы стороны, чей ход; сходивший получает прибавку', () => {
    let c: Clock = { w: 100_000, b: 100_000, runningSince: 0 };
    expect(remaining(c, 'w', 'w', 30_000)).toBe(70_000);
    expect(remaining(c, 'b', 'w', 30_000)).toBe(100_000);
    c = afterMove(c, TC, 'w', 3, 30_000);
    expect(c).toEqual({ w: 72_000, b: 100_000, runningSince: 30_000 });
    expect(remaining(c, 'b', 'b', 40_000)).toBe(90_000);
  });

  it('флаг — когда остаток стороны, чей ход, дошёл до 0', () => {
    const c = { w: 5_000, b: 100_000, runningSince: 1_000 };
    expect(flagged(c, 'w', 5_999)).toBe(false);
    expect(flagged(c, 'w', 6_000)).toBe(true);
    expect(remaining(c, 'w', 'w', 60_000)).toBe(0);
    expect(flagged(c, 'b', 60_000)).toBe(false);
    expect(flagged(null, 'w', 60_000)).toBe(false);
  });

  it('stopClock записывает остаток и останавливает часы', () => {
    expect(stopClock({ w: 10_000, b: 9_000, runningSince: 0 }, 'b', 4_000)).toEqual({ w: 10_000, b: 5_000, runningSince: null });
  });
});

describe('недостаток материала при флаге', () => {
  it('только король, король и слон, король и конь не матуют', () => {
    expect(canMate('8/8/8/4k3/8/8/8/4K3 w - - 0 1', 'w')).toBe(false);
    expect(canMate('8/8/8/4k3/8/8/8/2B1K3 w - - 0 1', 'w')).toBe(false);
    expect(canMate('8/8/8/4k3/8/8/8/1N2K3 w - - 0 1', 'w')).toBe(false);
    expect(canMate('8/8/8/4k3/8/8/8/1NB1K3 w - - 0 1', 'w')).toBe(true);
    expect(canMate('8/8/8/4k3/8/8/4P3/4K3 w - - 0 1', 'w')).toBe(true);
    expect(canMate('8/8/8/3qk3/8/8/8/4K3 w - - 0 1', 'b')).toBe(true);
    expect(canMate('8/8/8/3qk3/8/8/8/4K3 w - - 0 1', 'w')).toBe(false);
  });

  it('флаг: победа соперника или ничья, если ему нечем матовать', () => {
    // У белых флаг, у чёрных ферзь — победа чёрных.
    expect(flagResult('8/8/8/3qk3/8/8/8/4K3 w - - 0 1', 'w')).toBe('0-1');
    // У белых флаг, у чёрных только конь — ничья.
    expect(flagResult('8/8/8/3nk3/8/8/4Q3/4K3 w - - 0 1', 'w')).toBe('1/2-1/2');
    // У чёрных флаг, у белых пешка — победа белых.
    expect(flagResult('8/8/8/4k3/8/8/4P3/4K3 b - - 0 1', 'b')).toBe('1-0');
  });
});

describe('formatClock', () => {
  it('минуты:секунды, меньше 10 с — с десятыми', () => {
    expect(formatClock(300_000)).toBe('5:00');
    expect(formatClock(61_200)).toBe('1:02');
    expect(formatClock(29_000)).toBe('0:29');
    expect(formatClock(9_450)).toBe('9.4');
    expect(formatClock(-5)).toBe('0.0');
  });
});
