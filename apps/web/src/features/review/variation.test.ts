import type { EvaluateResult, EvaluateOptions } from '@chess/chess-core';
import type { FEN } from '@chess/contract';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildReviewGame } from './model';
import { setReviewAnalyzer, useReviewStore } from './reviewStore';
import { scholarAnalysis, scholarGame } from './testing';
import { rulesAt, setVariationEngineFactory, useVariation, variationClasses, variationEval, VARIATION_TIMEOUT_MS } from './variation';

interface Call {
  fen: FEN;
  signal: AbortSignal;
  resolve: (cp?: number) => void;
  reject: (e: Error) => void;
}
let calls: Call[] = [];
const dispose = vi.fn();
const evaluate = (fen: FEN, opts: EvaluateOptions) =>
  new Promise<EvaluateResult>((resolve, reject) => {
    opts.signal!.addEventListener('abort', () => reject(new Error('aborted')));
    calls.push({ fen, signal: opts.signal!, resolve: (value = 0) => resolve({ eval: { type: 'cp', value }, lines: [] }), reject });
  });

const s = () => useReviewStore.getState();
const v = () => useVariation.getState();
const flush = () => new Promise((r) => setTimeout(r, 0));
/** Ответить на все расчёты, пока движок просит новые. */
const answerAll = async () => {
  for (;;) {
    const live = calls.find((c) => !c.signal.aborted && !answered.has(c));
    if (!live) return;
    answered.add(live);
    live.resolve();
    await flush();
  }
};
const answered = new Set<Call>();

beforeEach(async () => {
  calls = [];
  answered.clear();
  dispose.mockReset();
  setReviewAnalyzer(async () => scholarAnalysis());
  setVariationEngineFactory(() => ({ evaluate, dispose, bestMove: vi.fn() }));
  s().prepare(scholarGame());
  await flush();
  s().openReview();
});
afterEach(() => {
  s().reset();
  setReviewAnalyzer(null);
  setVariationEngineFactory(null);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const TEN = ['d2d4', 'd7d5', 'c2c4', 'e7e6', 'b1c3', 'g8f6', 'c1g5', 'f8e7', 'e2e3', 'e8g8'];

describe('свой вариант в разборе (CHE-255)', () => {
  it('десять ходов за обе стороны с начальной позиции; возврат — на тот же ход и шаг, разбор не изменился', async () => {
    s().startReview();
    const { analysis, summary, curve, cursor } = s();
    for (const uci of TEN) s().playVariation(uci);
    expect(v().moves.map((m) => m.uci)).toEqual(TEN);
    expect(v().step).toBe(10);
    await answerAll();
    expect(variationClasses(v()).every(Boolean)).toBe(true);
    s().stopVariation();
    expect(v().base).toBeNull();
    expect(s()).toMatchObject({ analysis, summary, curve, cursor });
  });

  it('возвращает на шаг своей ошибки, а из линии движка — на тот же ход линии', () => {
    s().setViewer('b');
    s().goTo({ ply: 6, step: 'better' });
    s().playVariation('g7g6');
    expect(v().moves[0]).toMatchObject({ no: '3…', color: 'b' });
    s().stopVariation();
    expect(s().cursor).toEqual({ ply: 6, step: 'better' });

    s().startPreviewLine([{ uci: 'd8e7', san: 'Qe7' }, { uci: 'g1f3', san: 'Nf3' }]);
    s().playVariation('b1c3'); // после 3… Фe7 — вместо Кf3
    expect(rulesAt(v().base!, v().moves).fen()).toContain('/2N5/');
    s().stopVariation();
    expect(s().previewLine?.step).toBe(1);
    expect(s().cursor).toEqual({ ply: 6, step: 'better' });
  });

  it('«Назад» и другой ход заменяют продолжение, тот же ход его оставляет', () => {
    s().startReview();
    for (const uci of ['e2e4', 'e7e5', 'g1f3']) s().playVariation(uci);
    s().go('prev');
    s().go('prev');
    expect(v().step).toBe(1);
    s().playVariation('e7e5');
    expect(v()).toMatchObject({ step: 2 });
    expect(v().moves).toHaveLength(3);
    s().go('prev');
    s().playVariation('c7c5');
    expect(v().moves.map((m) => m.san)).toEqual(['e4', 'c5']);
    s().go('first');
    s().go('prev');
    expect(v().step).toBe(0);
    s().go('last');
    s().go('next');
    expect(v().step).toBe(2);
    expect(s().cursor.ply).toBe(0);
  });

  it('новый ход отменяет прошлый расчёт, но значок потом получает каждый ход', async () => {
    s().startReview();
    s().playVariation('e2e4');
    s().playVariation('e7e5');
    s().playVariation('g1f3');
    expect(calls.map((c) => c.signal.aborted)).toEqual([true, true, false]);
    expect(calls[2]!.fen).toBe(v().moves[2]!.fenAfter);
    expect(variationClasses(v())).toEqual([null, null, null]);
    await answerAll();
    expect(variationClasses(v()).every(Boolean)).toBe(true);
    expect(calls).toHaveLength(6); // две отменённые позиции посчитаны ещё раз, и начальная
  });

  it('мат, пат и ничья по повторению; дальше ходить нельзя', () => {
    s().goTo({ ply: 6, step: 'played' });
    s().playVariation('h5f7');
    expect(v().moves[0]!.end).toBe('checkmate');
    expect(variationEval(v(), 1)).toEqual({ type: 'mate', value: 0 });
    s().playVariation('e8f7');
    expect(v().moves).toHaveLength(1);

    s().startReview();
    for (let i = 0; i < 2; i++) for (const uci of ['g1f3', 'g8f6', 'f3g1', 'f6g8']) s().playVariation(uci);
    expect(v().moves.at(-1)!.end).toBe('threefold');
    expect(variationEval(v(), 8)).toEqual({ type: 'cp', value: 0 });

    const stalemate = ['e2e3', 'a7a5', 'd1h5', 'a8a6', 'h5a5', 'h7h5', 'h2h4', 'a6h6', 'a5c7', 'f7f6', 'c7d7', 'e8f7', 'd7b7', 'd8d3', 'b7b8', 'd3h7', 'b8c8', 'f7g6', 'c8e6'];
    s().startReview();
    for (const uci of stalemate) s().playVariation(uci);
    expect(v().moves.at(-1)!.end).toBe('stalemate');
  });

  it('повторение считается вместе с ходами партии', async () => {
    const shuffle = ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1'];
    s().prepare(buildReviewGame('shuffle', shuffle, '1-0', 'resign'));
    s().openReview();
    s().playVariation('f6g8');
    expect(v().moves[0]!.end).toBe('threefold');
  });

  it('превращение: без фигуры хода нет', () => {
    s().startReview();
    for (const uci of ['a2a4', 'b7b5', 'a4b5', 'a7a6', 'b5a6', 'c8b7', 'a6b7', 'h7h6']) s().playVariation(uci);
    s().playVariation('b7a8');
    expect(v().moves).toHaveLength(8);
    s().playVariation('b7a8n');
    expect(v().moves.at(-1)!.san).toBe('bxa8=N');
  });

  it('любой переход по разбору и закрытие убирают вариант', () => {
    for (const leave of [() => s().setPly(2), () => s().setTab('summary'), () => s().toOwnError(), () => s().closeReview()]) {
      s().setViewer('b');
      s().startReview();
      s().playVariation('e2e4');
      leave();
      expect(v().base).toBeNull();
    }
    expect(dispose).toHaveBeenCalled();
  });

  it('вариант из сводки возвращает в сводку', () => {
    s().setPly(5);
    s().setTab('summary');
    s().playVariation('g7g6');
    expect(s().tab).toBe('moves');
    s().stopVariation();
    expect(s()).toMatchObject({ tab: 'summary', cursor: { ply: 5, step: 'played' } });
  });

  it('сбой и молчание движка: пометка, следующий ход считает новый движок', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    s().startReview();
    s().playVariation('e2e4');
    calls[0]!.reject(new Error('OOM'));
    await flush();
    expect(v().failed).toBe(true);
    expect(dispose).toHaveBeenCalledTimes(1);
    s().playVariation('e7e5');
    expect(v().failed).toBe(false);
    await answerAll();
    expect(variationClasses(v()).every(Boolean)).toBe(true);

    vi.useFakeTimers();
    s().playVariation('g1f3');
    await vi.advanceTimersByTimeAsync(VARIATION_TIMEOUT_MS);
    expect(v().failed).toBe(true);
  });
});
