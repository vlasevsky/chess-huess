import type { Analysis } from '@chess/contract';
import type { AnalyzeOptions } from '@chess/chess-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setReviewAnalyzer, useReviewStore } from './reviewStore';
import { scholarAnalysis, scholarGame } from './testing';

interface Call {
  pgn: string;
  opts: AnalyzeOptions;
  resolve: (a: Analysis) => void;
  reject: (e: unknown) => void;
}
let calls: Call[] = [];

beforeEach(() => {
  calls = [];
  setReviewAnalyzer(
    (pgn, opts) =>
      new Promise<Analysis>((resolve, reject) => {
        calls.push({ pgn, opts, resolve, reject });
      }),
  );
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  useReviewStore.getState().reset();
  setReviewAnalyzer(null);
  vi.restoreAllMocks();
});

const flush = () => new Promise((r) => setTimeout(r, 0));
const s = () => useReviewStore.getState();

describe('reviewStore', () => {
  it('конец партии → разбор в фоне: прогресс, затем итоги', async () => {
    const g = scholarGame();
    s().prepare(g);
    expect(s().status).toBe('loading');
    expect(calls).toHaveLength(1);
    expect(calls[0]!.pgn).toBe(g.pgn);
    expect(calls[0]!.opts.depth).toBe(12);
    calls[0]!.opts.onProgress?.(3, 7);
    expect(s()).toMatchObject({ done: 3, total: 7 });
    calls[0]!.resolve(scholarAnalysis(g));
    await flush();
    expect(s().status).toBe('done');
    expect(s().summary?.b.counts.blunder).toBe(1);
    expect(s().curve).toHaveLength(8);
    expect(s().moments.some((m) => m.ply === 6)).toBe(true);
  });

  it('та же партия — второго разбора нет; reset отменяет разбор', () => {
    s().prepare(scholarGame());
    s().prepare(scholarGame());
    expect(calls).toHaveLength(1);
    s().reset();
    expect(calls[0]!.opts.signal?.aborted).toBe(true);
    expect(s().game).toBeNull();
  });

  it('ошибка движка → error с номером полухода; «Повторить разбор» запускает заново', async () => {
    s().prepare(scholarGame());
    calls[0]!.opts.onProgress?.(4, 7);
    calls[0]!.reject(new Error('OOM'));
    await flush();
    expect(s()).toMatchObject({ status: 'error', done: 4 });
    s().retry();
    expect(s().status).toBe('loading');
    expect(calls).toHaveLength(2);
  });

  it('разбор открывается на последнем ходе; навигация в пределах партии', () => {
    s().prepare(scholarGame());
    s().openReview();
    expect(s()).toMatchObject({ open: true, cursor: { ply: 7, step: 'played' } });
    s().go('next');
    expect(s().cursor.ply).toBe(7);
    s().go('prev');
    expect(s().cursor.ply).toBe(6);
    s().go('first');
    expect(s().cursor.ply).toBe(0);
    s().go('prev');
    expect(s().cursor.ply).toBe(0);
    s().setPly(99);
    expect(s().cursor.ply).toBe(7);
  });
});
