import { describe, expect, it } from 'vitest';
import type { Color, MoveClass } from '@chess/contract';
import { atEnd, boardPly, moveCursor, nextOwnError, ownErrors, stepsAt, type ReviewContext, type ReviewCursor } from './cursor';
import { buildReviewGame, punishmentOf } from './model';
import { fakeAnalysis, scholarAnalysis, scholarGame } from './testing';

const scholar = (viewer: Color | null): ReviewContext => {
  const game = scholarGame();
  return { game, analysis: scholarAnalysis(game), viewer };
};

/** 1. e4 e5 2. Фh5 Кc6 3. Фxf7+ Крxf7 4. Кf3: 3-й ход белых — `cls`, ответ соперника — `reply`. */
const queenGiven = (cls: MoveClass, reply = 'e8f7'): ReviewContext => {
  const game = buildReviewGame('k', ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'h5f7', 'e8f7', 'g1f3'], '0-1', 'resign');
  const good = { cls: 'good' as MoveClass, cp: 0 };
  const analysis = fakeAnalysis(game, [good, good, good, good, { cls, cp: -800, best: 'f1c4' }, { cls: 'best', cp: -800, best: reply }, good]);
  return { game, analysis, viewer: 'w' };
};

const walk = (ctx: ReviewContext, from: ReviewCursor, where: 'next' | 'prev') => {
  const seen = [from];
  for (let cur = from; ; ) {
    const to = moveCursor(ctx, cur, where);
    if (to === cur) return seen;
    seen.push(to);
    cur = to;
  }
};

describe('шаги разбора (CHE-253)', () => {
  it('свои ошибки — только стороны, которая смотрит; у зрителя их нет', () => {
    expect(ownErrors(scholar('b'))).toEqual([6]);
    expect(ownErrors(scholar('w'))).toEqual([]);
    expect(ownErrors(scholar(null))).toEqual([]);
    expect(nextOwnError(scholar('b'), { ply: 0, step: 'played' })).toEqual({ ply: 6, index: 1, total: 1 });
    expect(nextOwnError(scholar('b'), { ply: 6, step: 'before' })).toBeNull();
  });

  it('четыре шага у ошибки, промаха и зевка; неточность и ошибка соперника — один экран', () => {
    for (const cls of ['mistake', 'miss', 'blunder'] as const) {
      expect(stepsAt(queenGiven(cls), 5)).toEqual(['before', 'played', 'punish', 'better']);
    }
    expect(stepsAt(queenGiven('inaccuracy'), 5)).toEqual(['played']);
    expect(stepsAt({ ...queenGiven('blunder'), viewer: 'b' }, 5)).toEqual(['played']);
    expect(stepsAt({ ...queenGiven('blunder'), analysis: null }, 5)).toEqual(['played']);
  });

  it('наказания нет — шаг 3 пропущен: ответа нет или после промаха он тихий', () => {
    const last = queenGiven('blunder');
    last.analysis!.moves.length = 5;
    expect(stepsAt(last, 5)).toEqual(['before', 'played', 'better']);
    // 1. e4 — промах, ответ 1… e5 тихий.
    const quiet = scholar('w');
    quiet.analysis!.moves[0] = { ...quiet.analysis!.moves[0]!, classification: 'miss', bestMove: 'd2d4' };
    expect(stepsAt(quiet, 1)).toEqual(['before', 'played', 'better']);
    quiet.analysis!.moves[0]!.classification = 'mistake';
    expect(stepsAt(quiet, 1)).toEqual(['before', 'played', 'punish', 'better']);
  });

  it('«Дальше» проходит всю партию, «Назад» — тот же путь обратно', () => {
    const ctx = queenGiven('blunder');
    const forward = walk(ctx, { ply: 0, step: 'played' }, 'next');
    expect(forward).toHaveLength(8 + 3);
    expect(forward.at(-1)).toEqual({ ply: 7, step: 'played' });
    expect(atEnd(ctx, forward.at(-1)!)).toBe(true);
    expect(walk(ctx, forward.at(-1)!, 'prev')).toEqual([...forward].reverse());
    expect(moveCursor(ctx, { ply: 5, step: 'punish' }, 'first')).toEqual({ ply: 0, step: 'played' });
    expect(moveCursor(ctx, { ply: 5, step: 'punish' }, 'last')).toEqual({ ply: 7, step: 'played' });
  });

  it('на доске до ошибки и «как надо было» — позиция перед ходом', () => {
    expect((['before', 'played', 'punish', 'better'] as const).map((step) => boardPly({ ply: 5, step }))).toEqual([4, 5, 5, 4]);
  });

  it('на ошибке соперника наказать можете вы', () => {
    const { game, analysis } = queenGiven('blunder');
    const at = (mine: boolean) => punishmentOf(game!.plies[4]!, analysis!.moves[4], analysis!.moves[5], undefined, mine)?.reason;
    expect(at(false)).toBe('Под боем: соперник забирает ферзя (Kxf7)');
    expect(at(true)).toBe('Можно забрать ферзя (Kxf7)');
  });

  it('зевок в последнем ходе (сдача сразу после зевка): шаг «Чем накажут» берёт finalBestLine (CHE-300)', () => {
    const last = queenGiven('blunder');
    last.game!.plies.length = 5;
    last.analysis!.moves.length = 5;
    last.analysis!.finalBestLine = ['e8f7'];
    expect(stepsAt(last, 5)).toEqual(['before', 'played', 'punish', 'better']);
  });
});
