
import type { MoveAnalysis } from '@chess/contract';
import { describe, expect, it } from 'vitest';
import {
  buildReviewGame,
  canReview,
  cardFileName,
  navKey,
  plyVerdict,
  punishmentOf,
  reviewHeadline,
  sanOf,
  shareText,
  verdictNote,
} from './model';
import { arrowPath } from './parts';
import { scholarAnalysis, scholarGame } from './testing';

describe('партия для разбора', () => {
  it('ходы с номерами, клетками и позициями; PGN с итогом', () => {
    const g = scholarGame();
    expect(g.plies).toHaveLength(7);
    expect(g.plies[5]).toMatchObject({ ply: 6, color: 'b', san: 'Nf6', from: 'g8', to: 'f6', no: '3…' });
    expect(g.plies[6]).toMatchObject({ san: 'Qxf7#', no: '4.' });
    expect(g.pgn).toContain('[Result "1-0"]');
    expect(g.pgn).toContain('4. Qxf7#');
  });

  it('нелегальный ход обрывает список', () => {
    expect(buildReviewGame('k', ['e2e4', 'e2e4'], '*', null).plies).toHaveLength(1);
  });

  it('короткая партия (до 2-го хода) — без разбора, со 2-го хода — разбор есть', () => {
    const plies = (n: number) => buildReviewGame('k', ['e2e4', 'e7e5', 'g1f3', 'b8c6'].slice(0, n), '0-1', 'resign').plies;
    expect(canReview(plies(2))).toBe(false);
    expect(canReview(plies(3))).toBe(true);
    expect(canReview(plies(4))).toBe(true);
  });
});

describe('навигация', () => {
  it('клавиши ← → Home End; с модификаторами — нет', () => {
    expect(navKey({ key: 'ArrowLeft' })).toBe('prev');
    expect(navKey({ key: 'ArrowRight' })).toBe('next');
    expect(navKey({ key: 'Home' })).toBe('first');
    expect(navKey({ key: 'End' })).toBe('last');
    expect(navKey({ key: 'ArrowUp' })).toBeNull();
    expect(navKey({ key: 'ArrowLeft', altKey: true })).toBeNull();
  });
});

describe('оценка хода', () => {
  const g = scholarGame();
  const a = scholarAnalysis(g);

  it('не лучший ход — бейдж, стрелка и SAN лучшего хода', () => {
    const v = plyVerdict(g.plies[5]!, a.moves[5])!;
    expect(v.badge).toMatchObject({ mark: '??', label: 'Зевок', rate: 'blunder' });
    expect(v.arrow).toEqual(['d8', 'e7']);
    expect(v.bestSan).toBe('Qe7');
  });

  it('лучший ход — без стрелки; ✓ — «Ход по плану»', () => {
    const best = plyVerdict(g.plies[6]!, a.moves[6])!;
    expect(best.arrow).toBeNull();
    expect(verdictNote(best)).toBe('Лучший ход в позиции');
    expect(verdictNote(plyVerdict(g.plies[3]!, a.moves[3])!)).toBe('Ход по плану');
  });

  it('CHE-101: для brilliant/great/book/forced стрелка скрыта, для miss — показана', () => {
    const base = a.moves[5]!;
    for (const classification of ['best', 'brilliant', 'great', 'book', 'forced'] as const) {
      expect(plyVerdict(g.plies[5]!, { ...base, classification })!.arrow).toBeNull();
    }
    const miss = plyVerdict(g.plies[5]!, { ...base, classification: 'miss' })!;
    expect(miss.arrow).toEqual(['d8', 'e7']);
    expect(miss.bestSan).toBe('Qe7');
  });

  it('разбор ещё не дошёл — оценки нет', () => {
    expect(plyVerdict(g.plies[0]!, undefined)).toBeNull();
  });

  it('SAN хода движка; пустой ход — null', () => {
    expect(sanOf(g.plies[0]!.fenBefore, 'g1f3')).toBe('Nf3');
    expect(sanOf(g.plies[0]!.fenBefore, '')).toBeNull();
  });

  it('стрелка конём — уголком: сначала длинная сторона', () => {
    // g1→f3: длинная сторона по вертикали.
    expect(arrowPath('g1', 'f3', 'w').match(/[ML]/g)).toHaveLength(3);
    expect(arrowPath('e2', 'e4', 'w').match(/[ML]/g)).toHaveLength(2);
    expect(arrowPath('g1', 'f3', 'w').startsWith('M65.00,75.00L65.00,55.00')).toBe(true);
  });
});

describe('подписи итога', () => {
  it('в панели: с моей стороны или нейтрально', () => {
    expect(reviewHeadline('1-0', 'resign', 'w')).toEqual({ lead: 'Победа', reason: 'соперник сдался' });
    expect(reviewHeadline('1-0', 'resign', 'b')).toEqual({ lead: 'Поражение', reason: 'вы сдались' });
    expect(reviewHeadline('0-1', 'timeout', 'w')).toEqual({ lead: 'Поражение', reason: 'у вас вышло время' });
    expect(reviewHeadline('1-0', 'resign', null)).toEqual({ lead: 'Победа белых', reason: 'чёрные сдались' });
    expect(reviewHeadline('1/2-1/2', 'agreement', 'w')).toEqual({ lead: 'Ничья', reason: 'по согласию' });
    expect(reviewHeadline('1-0', 'checkmate', 'w').reason).toBe('мат');
  });

  it('имя файла и дата карточки', () => {
    const d = new Date(2026, 11, 8);
    expect(cardFileName(d)).toBe('chessberry-2026-12-08.png');
  });
});

describe('мат в N ходов (CHE-276)', () => {
  const p = buildReviewGame('k', ['f2f3', 'e7e5'], '*', null).plies[0]!;
  it.each([
    [1, '1 ход'],
    [2, '2 хода'],
    [5, '5 ходов'],
    [11, '11 ходов'],
    [21, '21 ход'],
  ])('число ходов склоняется: %i', (n, text) => {
    const a = { classification: 'blunder', evalAfter: { type: 'mate', value: -n } } as MoveAnalysis;
    expect(punishmentOf(p, a, { bestLine: ['e7e5'] } as unknown as MoveAnalysis)?.reason).toBe(`Ведёт к мату в ${text} (e5)`);
  });
});

describe('текст к карточке (CHE-241)', () => {
  const game = (result: '1-0' | '0-1' | '1/2-1/2') => ({ ...scholarGame(), result });
  it('победа, ничья; после поражения и без своей стороны — нет', () => {
    expect(shareText(game('1-0'), 'w', 'Boris')).toBe('Победа над Boris за 4 хода на ChessBerry 🍓♟ Сыграем? chessberry.app');
    expect(shareText(game('1/2-1/2'), 'b', 'Boris')).toBe('Ничья. Сыграем ещё? chessberry.app');
    expect(shareText(game('1-0'), 'b', 'Boris')).toBeNull();
    expect(shareText(game('1-0'), null, 'Boris')).toBeNull();
  });

  it.each([
    [1, '1 ход'],
    [2, '2 хода'],
    [5, '5 ходов'],
    [11, '11 ходов'],
    [21, '21 ход'],
    [34, '34 хода'],
  ])('число ходов склоняется: %i', (moves, text) => {
    const plies = Array.from({ length: moves * 2 - 1 }, () => scholarGame().plies[0]!);
    expect(shareText({ result: '1-0', plies }, 'w', 'Boris')).toContain(` за ${text} на `);
  });
});
