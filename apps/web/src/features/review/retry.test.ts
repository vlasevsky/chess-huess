import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { judgeRetryMove, RETRY_MAX_ATTEMPTS, RETRY_SHOW_MS, RETRY_TEXT, setRetryEngineFactory, useReviewRetry } from './retry';
import { scholarGame } from './testing';

const cp = (value: number) => ({ type: 'cp' as const, value });

beforeEach(() => {
  useReviewRetry.getState().close();
});

describe('CHE-135: «Найти лучший ход» в разборе', () => {
  it('оценивает верный ход, «Неплохо, но есть лучше» и «Не то — попробуйте ещё»', () => {
    expect(judgeRetryMove('d8e7', 'd8e7', 'b', cp(40))).toBe('correct');
    expect(judgeRetryMove('d8f6', 'd8e7', 'b', cp(40), cp(45))).toBe('correct');
    expect(judgeRetryMove('d8f6', 'd8e7', 'b', cp(40), cp(75))).toBe('close');
    expect(judgeRetryMove('g8f6', 'd8e7', 'b', cp(40), cp(500))).toBe('wrong');
    expect(RETRY_TEXT.correct).toBe('Верно!');
    expect(RETRY_TEXT.close).toBe('Неплохо, но есть лучше');
    expect(RETRY_TEXT.wrong).toBe('Не то — попробуйте ещё');
  });

  it('раскрывает ответ после верного хода, 3 промахов или «Показать ответ»', () => {
    const s = useReviewRetry.getState();
    s.start(6);
    expect(useReviewRetry.getState()).toMatchObject({ ply: 6, attempts: 0, revealed: false });

    s.submit('wrong');
    s.submit('close');
    expect(useReviewRetry.getState()).toMatchObject({ attempts: 2, verdict: 'close', revealed: false });

    s.submit('wrong');
    expect(useReviewRetry.getState()).toMatchObject({ attempts: RETRY_MAX_ATTEMPTS, verdict: 'wrong', revealed: true });

    s.start(6);
    s.reveal();
    expect(useReviewRetry.getState().revealed).toBe(true);
  });

  describe('проверка хода движком', () => {
    const task = { fenBefore: scholarGame().plies[5]!.fenBefore, color: 'b' as const, best: 'd8e7', evalBefore: cp(40) };
    const evaluate = vi.fn();
    const dispose = vi.fn();
    beforeEach(() => {
      vi.useFakeTimers();
      evaluate.mockReset();
      dispose.mockReset();
      setRetryEngineFactory(() => ({ evaluate, dispose, bestMove: vi.fn() }));
      useReviewRetry.getState().start(6);
    });
    afterEach(() => {
      useReviewRetry.getState().close();
      setRetryEngineFactory(null);
      vi.useRealTimers();
      vi.restoreAllMocks();
    });
    const attempt = async (uci: string) => {
      const done = useReviewRetry.getState().attempt(task, uci);
      await vi.advanceTimersByTimeAsync(RETRY_SHOW_MS);
      await done;
    };

    it('«есть лучше» засчитывает попытку, почти равный лучшему ход — верный', async () => {
      evaluate.mockResolvedValueOnce({ eval: cp(75), lines: [] });
      await attempt('d8f6');
      expect(useReviewRetry.getState()).toMatchObject({ attempts: 1, verdict: 'close', revealed: false, tried: null });
      evaluate.mockResolvedValueOnce({ eval: cp(45), lines: [] });
      await attempt('g7g6');
      expect(useReviewRetry.getState()).toMatchObject({ attempts: 2, verdict: 'correct', revealed: true });
    });

    it('сбой движка попытку не тратит', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      evaluate.mockRejectedValueOnce(new Error('OOM'));
      await attempt('g8f6');
      expect(useReviewRetry.getState()).toMatchObject({ attempts: 0, verdict: null, failed: true });
      expect(dispose).toHaveBeenCalled();
    });

    it('ушли с хода, пока движок считал, — ответ не приходит', async () => {
      evaluate.mockResolvedValueOnce({ eval: cp(500), lines: [] });
      const done = useReviewRetry.getState().attempt(task, 'g8f6');
      useReviewRetry.getState().close();
      await vi.advanceTimersByTimeAsync(RETRY_SHOW_MS);
      await done;
      expect(useReviewRetry.getState()).toMatchObject({ ply: null, attempts: 0, verdict: null });
    });
  });
});
