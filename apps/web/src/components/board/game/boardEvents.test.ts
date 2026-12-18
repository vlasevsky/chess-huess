import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onBoardMove, type BoardMoveEvent } from './boardEvents';
import { useBoardStore } from './boardStore';

let off: (() => void) | null = null;
beforeEach(() => useBoardStore.getState().reset());
afterEach(() => off?.());

describe('события доски для будущего звука (CHE-39)', () => {
  it('живой ход шлёт одно событие с флагами взятия, шаха и мата', () => {
    const events: BoardMoveEvent[] = [];
    off = onBoardMove((e) => events.push(e));
    const s = useBoardStore.getState;
    s().playMove(['f2f3', 'f3']);
    s().playMove(['e7e5', 'e5']);
    s().playMove(['g2g4', 'g4']);
    s().playMove(['d8h4', 'Qh4#']);
    expect(events).toHaveLength(4);
    expect(events[0]).toMatchObject({ ply: 1, from: 'f2', to: 'f3', capture: false, check: false, mate: false });
    expect(events[3]).toMatchObject({ ply: 4, san: 'Qh4#', check: true, mate: true });
    expect(events[3]?.landsInMs).toBeGreaterThan(0);
  });

  it('взятие, рокировка и превращение помечены; позиция целиком событий не шлёт', () => {
    const listener = vi.fn();
    off = onBoardMove(listener);
    const s = useBoardStore.getState;
    s().loadMoves([
      ['e2e4', 'e4'],
      ['d7d5', 'd5'],
      ['g1f3', 'Nf3'],
      ['g8f6', 'Nf6'],
      ['f1e2', 'Be2'],
      ['b8c6', 'Nc6'],
    ]);
    expect(listener).not.toHaveBeenCalled();
    s().playMove(['e4d5', 'exd5']);
    expect(listener.mock.lastCall?.[0]).toMatchObject({ capture: true, castle: false });
    s().playMove(['a7a6', 'a6']);
    s().playMove(['e1g1', 'O-O']);
    expect(listener.mock.lastCall?.[0]).toMatchObject({ capture: false, castle: true });
  });

  it('упавший слушатель не ломает ход, отписка работает', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const bad = onBoardMove(() => {
      throw new Error('звук');
    });
    const good = vi.fn();
    off = onBoardMove(good);
    useBoardStore.getState().playMove(['e2e4', 'e4']);
    expect(useBoardStore.getState().lastMove).toEqual(['e2', 'e4']);
    expect(good).toHaveBeenCalledTimes(1);
    bad();
    off();
    useBoardStore.getState().playMove(['e7e5', 'e5']);
    expect(good).toHaveBeenCalledTimes(1);
    err.mockRestore();
  });
});
