import { START_FEN, type Engine } from '@chess/chess-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHECK_DEPTH, classifyPlayedMove, runMoveCheck } from './check';
import { fakeEngine, SECRET_BEST } from './fakeEngine';

afterEach(() => vi.useRealTimers());

describe('classifyPlayedMove', () => {
  it('результат — только { ply, cls }: ни лучшего хода, ни линий', async () => {
    const engine = fakeEngine();
    const r = await classifyPlayedMove(engine, { fenBefore: START_FEN, uci: 'e2e4', ply: 0 });
    expect(Object.keys(r).sort()).toEqual(['cls', 'ply']);
    expect(r).toEqual({ ply: 0, cls: 'excellent' });
    expect(JSON.stringify(r)).not.toContain(SECRET_BEST.uci);
  });

  it('две оценки — до и после хода, depth 12 и multiPv 1, как в разборе', async () => {
    const engine = fakeEngine();
    await classifyPlayedMove(engine, { fenBefore: START_FEN, uci: 'e2e4', ply: 0 });
    expect(CHECK_DEPTH).toBe(12);
    expect(engine.evaluate).toHaveBeenCalledTimes(2);
    expect(engine.evaluate).toHaveBeenNthCalledWith(1, START_FEN, expect.objectContaining({ depth: 12, multiPv: 1 }));
    expect(vi.mocked(engine.evaluate).mock.calls[1]![0]).toMatch(/^rnbqkbnr\/pppppppp\/8\/8\/4P3\/8\/PPPP1PPP\/RNBQKBNR b /);
  });

  it('ход движка (`lines[0][0]`) — «best»', async () => {
    const r = await classifyPlayedMove(fakeEngine(), { fenBefore: START_FEN, uci: SECRET_BEST.uci, ply: 0 });
    expect(r.cls).toBe('best');
  });

  it('большая потеря — зевок', async () => {
    const engine = fakeEngine(async (fen) =>
      fen === START_FEN ? { eval: { type: 'cp', value: 30 }, lines: [['e2e4']] } : { eval: { type: 'cp', value: -900 }, lines: [['d8h4']] },
    );
    const r = await classifyPlayedMove(engine, { fenBefore: START_FEN, uci: 'f2f3', ply: 0 });
    expect(r).toEqual({ ply: 0, cls: 'blunder' });
  });

  it('нелегальный ход — ошибка, движок не зовётся', async () => {
    const engine = fakeEngine();
    await expect(classifyPlayedMove(engine, { fenBefore: START_FEN, uci: 'e2e5', ply: 0 })).rejects.toThrow();
    expect(engine.evaluate).not.toHaveBeenCalled();
  });
});

describe('runMoveCheck', () => {
  it('свой экземпляр движка на проверку, dispose после', async () => {
    const engine = fakeEngine();
    const create = vi.fn(() => engine);
    await runMoveCheck({ fenBefore: START_FEN, uci: 'e2e4', ply: 0 }, create);
    expect(create).toHaveBeenCalledTimes(1);
    expect(engine.dispose).toHaveBeenCalledTimes(1);
  });

  it('нет ответа 10 с — ошибка, движок закрыт, запрос отменён', async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const engine = fakeEngine((_fen, opts) => {
      signal = opts.signal;
      return new Promise(() => {});
    });
    const p = runMoveCheck({ fenBefore: START_FEN, uci: 'e2e4', ply: 0 }, () => engine as Engine);
    const done = expect(p).rejects.toThrow('не ответил');
    await vi.advanceTimersByTimeAsync(9_999);
    expect(engine.dispose).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(signal?.aborted).toBe(true);
    expect(engine.dispose).toHaveBeenCalledTimes(1);
  });

  it('движок упал — ошибка, dispose', async () => {
    const engine = fakeEngine(async () => {
      throw new Error('worker crashed');
    });
    await expect(runMoveCheck({ fenBefore: START_FEN, uci: 'e2e4', ply: 0 }, () => engine)).rejects.toThrow();
    expect(engine.dispose).toHaveBeenCalledTimes(1);
  });
});
