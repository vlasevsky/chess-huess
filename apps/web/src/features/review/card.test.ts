import type { Color, EndReason, GameResult } from '@chess/contract';
import { describe, expect, it } from 'vitest';
import { fromGame } from '@/features/history/entries';
import { game } from '@/features/history/testing';
import { summarizeGame } from '@chess/chess-core';
import { advantageText, cardSubject, controlOf, needsCrown } from './card';
import { buildReviewGame, type ReviewPly } from './model';
import { fakeAnalysis, SCHOLAR } from './testing';

const EVEN = { w: 80, b: 80 };

/** Партия из `plies` полуходов, которая кончилась позицией `board`. */
function ended(board: string, endReason: EndReason = 'resign', plies = 45) {
  const last = { fenAfter: `${board} w - - 0 1` } as ReviewPly;
  return { plies: Array.from({ length: plies }, () => last), initialFen: 'x', endReason };
}
const FULL = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';

describe('чья карточка', () => {
  it.each<[GameResult, Color | null, ReturnType<typeof cardSubject>]>([
    ['1-0', 'w', 'w'],
    ['0-1', 'b', 'b'],
    ['1-0', 'b', null],
    ['0-1', 'w', null],
    ['1-0', null, 'w'],
    ['0-1', null, 'b'],
    ['1/2-1/2', 'b', 'b'],
    ['1/2-1/2', null, 'both'],
    ['*', 'w', null],
    ['*', null, null],
  ])('%s, я — %s → %s', (result, me, want) => {
    expect(cardSubject(result, me)).toBe(want);
  });
});

describe('перевес победителя', () => {
  it('мат важнее материала и точности; ход — полный, у белых и у чёрных', () => {
    expect(advantageText(buildReviewGame('k', SCHOLAR, '1-0', 'checkmate'), 'w', { w: 99, b: 10 })).toBe('Мат на 4-м ходу');
    // «Дурацкий мат» чёрных: 4 полухода — 2-й ход.
    expect(advantageText(buildReviewGame('k', ['f2f3', 'e7e5', 'g2g4', 'd8h4'], '0-1', 'checkmate'), 'b', EVEN)).toBe('Мат на 2-м ходу');
    // Мат при отставании в материале: чужого перевеса на карточке нет.
    expect(advantageText(ended('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/4K2R', 'checkmate'), 'w', { w: 40, b: 90 })).toBe('Мат на 23-м ходу');
  });

  it.each<EndReason>(['resign', 'timeout'])('%s: материал с +3, раньше точности', (reason) => {
    const noKnight = 'rnbqkb1r/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
    expect(advantageText(ended(noKnight, reason), 'w', { w: 95, b: 40 })).toBe('+3 — перевес в материале');
    // Две пешки — мало.
    const twoPawns = 'rnbqkbnr/pppppp2/8/8/8/8/PPPPPPPP/RNBQKBNR';
    expect(advantageText(ended(twoPawns, reason), 'w', EVEN)).toBe('Победа за 23 хода');
  });

  it('перевес чёрных считается за чёрных, превращённые фигуры учтены', () => {
    expect(advantageText(ended('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBN1'), 'b', EVEN)).toBe('+5 — перевес в материале');
    expect(advantageText(ended('4k3/8/8/8/8/8/8/3QKQ2'), 'w', EVEN)).toBe('+18 — перевес в материале');
  });

  it('«Лишний ферзь» — только когда остальное поровну', () => {
    expect(advantageText(ended('rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR'), 'w', EVEN)).toBe('Лишний ферзь');
    // Ферзь за ладью: +4, а не «лишний ферзь».
    expect(advantageText(ended('rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBN1'), 'w', EVEN)).toBe('+4 — перевес в материале');
    // Ферзь против двух ладей: по очкам хуже — о ферзе молчим.
    expect(advantageText(ended('r3k2r/8/8/8/8/8/8/3QK3'), 'w', EVEN)).toBe('Победа за 23 хода');
  });

  it('точность — с разницы в 10 целых процентов', () => {
    expect(advantageText(ended(FULL), 'w', { w: 87, b: 62 })).toBe('Точность 87% против 62%');
    expect(advantageText(ended(FULL), 'b', { w: 70, b: 80 })).toBe('Точность 80% против 70%');
    expect(advantageText(ended(FULL), 'w', { w: 79, b: 70 })).toBe('Победа за 23 хода');
    // На картинке 90 и 80: сравниваем то, что видно.
    expect(advantageText(ended(FULL), 'w', { w: 89.5, b: 80.4 })).toBe('Точность 90% против 80%');
    expect(advantageText(ended(FULL), 'w', { w: 89.4, b: 79.5 })).toBe('Победа за 23 хода');
  });

  it('у стороны одни книжные ходы — точности нет, а не 0%', () => {
    const g = buildReviewGame('k', SCHOLAR.slice(0, 6), '1-0', 'resign');
    const s = summarizeGame(fakeAnalysis(g, g.plies.map((p) => ({ cls: p.color === 'b' ? 'book' : 'best', cp: 30 }))), g.pgn);
    expect(s.b.accuracy).toBeNull();
    expect(s.w.accuracy).toBe(0);
    expect(advantageText(ended(FULL), 'b', { w: 0, b: 90 })).toBe('Точность 90% против 0%');
    expect(advantageText(ended(FULL), 'w', { w: 90, b: null })).toBe('Победа за 23 хода');
    expect(advantageText(ended(FULL), 'w', { w: null, b: 40 })).toBe('Победа за 23 хода');
  });

  it('проигравший сильнее в чём угодно — этого числа нет (все сочетания)', () => {
    const boards = [FULL, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR', 'rnbqkbnr/pppp4/8/8/8/8/PPPPPPPP/RNBQKBNR', '3qk3/8/8/8/8/8/8/RR2K3', 'k7/8/8/8/8/8/8/K7'];
    const values: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
    for (const board of boards) {
      for (const winner of ['w', 'b'] as const) {
        const diff = [...board].reduce((s, ch) => {
          const v = values[ch.toLowerCase()] ?? 0;
          return s + ((ch === ch.toLowerCase()) === (winner === 'b') ? v : -v);
        }, 0);
        for (const w of [0, 35, 60, 69.6, 70, 100]) {
          for (const b of [0, 35, 60, 69.6, 70, 100]) {
            for (const reason of ['resign', 'timeout'] as const) {
              const text = advantageText(ended(board, reason), winner, { w, b });
              const [mine, theirs] = winner === 'w' ? [w, b] : [b, w];
              if (/перевес|ферзь/.test(text)) expect(diff).toBeGreaterThanOrEqual(3);
              else if (text.startsWith('Точность')) {
                expect(mine).toBeGreaterThan(theirs);
                expect(text).toBe(`Точность ${Math.round(mine)}% против ${Math.round(theirs)}%`);
              } else expect(text).toBe('Победа за 23 хода');
            }
          }
        }
      }
    }
  });

  it.each([
    [2, '1 ход'],
    [4, '2 хода'],
    [8, '4 хода'],
    [9, '5 ходов'],
    [22, '11 ходов'],
    [28, '14 ходов'],
    [42, '21 ход'],
    [44, '22 хода'],
    [50, '25 ходов'],
    [222, '111 ходов'],
    [242, '121 ход'],
  ])('%i полуходов — «Победа за %s»', (plies, text) => {
    expect(advantageText(ended(FULL, 'timeout', plies), 'w', EVEN)).toBe(`Победа за ${text}`);
  });
});

it('контроль отдельно от числа ходов', () => {
  expect(controlOf('28 ходов · 5+0')).toBe('5+0');
  expect(controlOf('28 ходов')).toBe('');
  expect(controlOf('28 ходов · Без лимита')).toBe('без лимита');
});

it('корона — всем, кроме m08', () => {
  expect([1, 7, 8, 9, undefined].map(needsCrown)).toEqual([true, true, false, true, true]);
});

it('изменение рейтинга доходит до карточки и из истории партий', () => {
  const ratingChange = { w: { before: 1200, after: 1214 }, b: { before: 1300, after: 1286 } };
  expect(fromGame(game('g1', { rated: true, ratingChange }), 'me').ratingChange).toEqual(ratingChange);
  expect(fromGame(game('g2', { ratingChange: null }), 'me')).not.toHaveProperty('ratingChange');
});
