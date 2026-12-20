import { beforeEach, describe, expect, it } from 'vitest';
import { judgeRetryMove, RETRY_MAX_ATTEMPTS, RETRY_TEXT, useReviewRetry } from './retry';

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
});
