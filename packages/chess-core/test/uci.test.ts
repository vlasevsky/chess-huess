import { AI_LEVELS } from '@chess/contract';
import { describe, expect, it } from 'vitest';
import { AI_LEVEL_PARAMS, parseBestMove, parseInfo, toWhitePov } from '../src/index';

describe('разбор UCI', () => {
  it('info с cp, multipv и pv', () => {
    expect(
      parseInfo('info depth 5 seldepth 7 multipv 2 score cp -40 nodes 3384 nps 1 hashfull 0 time 18 pv e2e4 e7e5'),
    ).toEqual({ depth: 5, multipv: 2, score: { type: 'cp', value: -40 }, bound: false, pv: ['e2e4', 'e7e5'] });
  });

  it('info с матом и границей', () => {
    expect(parseInfo('info depth 3 score mate 2 lowerbound nodes 10 pv f7g7')).toMatchObject({
      score: { type: 'mate', value: 2 },
      bound: true,
      multipv: 1,
    });
  });

  it('info string и прочее — null', () => {
    expect(parseInfo('info string NNUE evaluation using nn.bin')).toBeNull();
    expect(parseInfo('info depth 1 currmove e2e4 currmovenumber 1')).toBeNull();
    expect(parseInfo('uciok')).toBeNull();
  });

  it('bestmove', () => {
    expect(parseBestMove('bestmove e7e8q ponder a2a1')).toEqual({ move: 'e7e8q' });
    expect(parseBestMove('bestmove (none)')).toEqual({ move: null });
    expect(parseBestMove('readyok')).toBeNull();
  });

  it('оценка переводится на сторону белых', () => {
    expect(toWhitePov({ type: 'cp', value: 30 }, 'w')).toEqual({ type: 'cp', value: 30 });
    expect(toWhitePov({ type: 'cp', value: 30 }, 'b')).toEqual({ type: 'cp', value: -30 });
    expect(toWhitePov({ type: 'mate', value: -2 }, 'b')).toEqual({ type: 'mate', value: 2 });
    expect(toWhitePov({ type: 'cp', value: 0 }, 'b')).toEqual({ type: 'cp', value: 0 });
  });
});

describe('таблица уровней ИИ', () => {
  it('есть все уровни из контракта, сила растёт монотонно', () => {
    expect(Object.keys(AI_LEVEL_PARAMS).map(Number)).toEqual([...AI_LEVELS]);
    for (let i = 1; i < AI_LEVELS.length; i++) {
      const a = AI_LEVEL_PARAMS[AI_LEVELS[i - 1]!];
      const b = AI_LEVEL_PARAMS[AI_LEVELS[i]!];
      expect(b.skill).toBeGreaterThan(a.skill);
      expect(b.depth).toBeGreaterThan(a.depth);
      expect(b.movetimeMs).toBeGreaterThan(a.movetimeMs);
      expect(b.randomMoveChance).toBeLessThanOrEqual(a.randomMoveChance);
    }
    expect(AI_LEVEL_PARAMS[5]).toMatchObject({ skill: 20, randomMoveChance: 0 });
  });
});
