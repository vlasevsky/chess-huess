import { describe, expect, it } from 'vitest';
import { firstMoveBanner, firstMoveDeadline, secondsLeft } from './firstMove';

const T0 = Date.parse('2026-12-17T10:00:00.000Z');
const iso = (ms: number) => new Date(ms).toISOString();

const timed = { timeControl: { initialSec: 300, incrementSec: 0 } };

describe('срок первого хода', () => {
  it('без лимита срока нет ни у белых, ни у чёрных (CHE-183)', () => {
    const untimed = { status: 'active' as const, timeControl: null, updatedAt: iso(T0) };
    expect(firstMoveDeadline(untimed, [])).toBeNull();
    expect(firstMoveDeadline(untimed, [{ createdAt: iso(T0 + 7000) }])).toBeNull();
  });

  it('полуход 0 — от updatedAt (вход соперника), полуход 1 — от первого хода', () => {
    expect(firstMoveDeadline({ ...timed, status: 'active', updatedAt: iso(T0) }, [])).toBe(T0 + 30_000);
    expect(firstMoveDeadline({ ...timed, status: 'active', updatedAt: iso(T0) }, [{ createdAt: iso(T0 + 7000) }])).toBe(T0 + 37_000);
  });

  it('после двух полуходов, вне active и без даты — срока нет', () => {
    const two = [{ createdAt: iso(T0) }, { createdAt: iso(T0 + 1000) }];
    expect(firstMoveDeadline({ ...timed, status: 'active', updatedAt: iso(T0) }, two)).toBeNull();
    expect(firstMoveDeadline({ ...timed, status: 'aborted', updatedAt: iso(T0) }, [])).toBeNull();
    expect(firstMoveDeadline({ ...timed, status: 'waiting', updatedAt: iso(T0) }, [])).toBeNull();
    expect(firstMoveDeadline({ ...timed, status: 'active', updatedAt: '' }, [])).toBeNull();
  });

  it('целые секунды с округлением вверх, не ниже 0', () => {
    expect(secondsLeft(T0 + 30_000, T0)).toBe(30);
    expect(secondsLeft(T0 + 30_000, T0 + 6_001)).toBe(24);
    expect(secondsLeft(T0 + 30_000, T0 + 29_999)).toBe(1);
    expect(secondsLeft(T0 + 30_000, T0 + 30_000)).toBe(0);
    expect(secondsLeft(T0 + 30_000, T0 + 40_000)).toBe(0);
  });
});

describe('баннер первого хода', () => {
  const deadline = T0 + 30_000;

  it('мой ход: выделенное начало, info до 10 с, urgent с 10 с', () => {
    const info = firstMoveBanner('w', 'w', deadline, T0 + 6000);
    expect(info).toMatchObject({ kind: 'info', mine: true, lead: 'Ваш первый ход.', sec: 24 });
    expect(info.sr).toBe('Сделайте первый ход за 30 секунд, иначе партия отменится.');
    expect(firstMoveBanner('w', 'w', deadline, T0 + 19_999).kind).toBe('info');
    const urgent = firstMoveBanner('w', 'w', deadline, T0 + 20_000);
    expect(urgent).toMatchObject({ kind: 'urgent', sec: 10 });
    expect(urgent.sr).toMatch(/Осталось 10 секунд\.$/);
  });

  it('ход соперника не краснеет и при ≤ 10 с', () => {
    const b = firstMoveBanner('b', 'w', deadline, T0 + 27_000);
    expect(b).toMatchObject({ kind: 'info', mine: false, lead: 'Ждём первый ход соперника.', sec: 3 });
    expect(b.sr).toBe('Соперник должен сделать первый ход за 30 секунд, иначе партия отменится.');
  });

  it('наблюдатель видит цвет', () => {
    expect(firstMoveBanner('w', null, deadline, T0 + 25_000)).toMatchObject({ kind: 'info', lead: 'Ждём первый ход белых.' });
    expect(firstMoveBanner('b', null, deadline, T0).lead).toBe('Ждём первый ход чёрных.');
  });
});
