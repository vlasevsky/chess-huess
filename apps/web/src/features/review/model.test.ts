
import type { MoveAnalysis } from '@chess/contract';
import { describe, expect, it } from 'vitest';
import {
  betterNoteOf,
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
import { fakeAnalysis, scholarAnalysis, scholarGame } from './testing';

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

describe('объяснение причин ошибок на эталонных позициях (CHE-291)', () => {
  it('прямая потеря фигуры под боем и многоходовой шах с выигрышем фигуры', () => {
    // 1. e4 e5 2. Qh5 Nc6 3. Qxf7+ Kxf7 — ферзь под боем.
    const g1 = buildReviewGame('mat1', ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'h5f7', 'e8f7'], '0-1', 'resign');
    const a1 = fakeAnalysis(g1, [
      { cls: 'good', cp: 0 },
      { cls: 'good', cp: 0 },
      { cls: 'good', cp: 0 },
      { cls: 'good', cp: 0 },
      { cls: 'blunder', cp: -850, best: 'f1c4' },
      { cls: 'best', cp: -850, best: 'e8f7' },
    ]);
    const p1 = punishmentOf(g1.plies[4]!, a1.moves[4], a1.moves[5]);
    expect(p1?.kind).toBe('capture');
    expect(p1?.reason).toBe('Под боем: соперник забирает ферзя (Kxf7)');

    // Шах с выигрышем коня по фактической линии (Qa5+ Bd2 Qxa5 / с коня на a5):
    // Позиция: белые на c3/e4, чёрный конь на b6, после 1. c4? чёрные играют Qa5+ 2. Bd2 ...
    // Проще: белые играют g3?, чёрные дают шах Qa5+ и забирают незащищённого коня на a4 после Bd2 Qxa4.
    const fen = 'r2qk2r/pp1ppppp/8/8/N7/8/PPP1PPPP/R1BQK2R w KQkq - 0 1';
    const g2 = buildReviewGame('fork', ['g2g3', 'd8a5'], '0-1', 'resign', fen);
    const a2 = fakeAnalysis(g2, [
      { cls: 'blunder', cp: -320, best: 'a4c3' },
      { cls: 'best', cp: -320, best: 'd8a5' },
    ]);
    a2.moves[1] = { ...a2.moves[1]!, bestLine: ['d8a5', 'c2c3', 'a5a4'] };
    const p2 = punishmentOf(g2.plies[0]!, a2.moves[0], a2.moves[1]);
    expect(p2?.kind).toBe('check');
    expect(p2?.reason).toBe('Соперник даёт шах Qa5+ и выигрывает коня');
  });

  it('угроза мата, пропущенный мат и проведение пешки', () => {
    // Пропущенный мат в 1 ход на 4. Qxf7# (вместо этого белые сыграли 4. d3).
    const g = buildReviewGame('miss-mate', ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'd2d3', 'f6h5'], '0-1', 'resign');
    const a = fakeAnalysis(g, [
      { cls: 'book', cp: 20 },
      { cls: 'book', cp: 20 },
      { cls: 'good', cp: 15 },
      { cls: 'good', cp: 20 },
      { cls: 'good', cp: 10 },
      { cls: 'blunder', cp: 900, best: 'd8e7' },
      { cls: 'miss', cp: -800, best: 'h5f7' },
      { cls: 'best', cp: -800, best: 'f6h5' },
    ]);
    a.moves[6] = {
      ...a.moves[6]!,
      evalBefore: { type: 'mate', value: 1 },
      evalAfter: { type: 'cp', value: -800 },
      bestLine: ['h5f7'],
    };
    expect(betterNoteOf(g.plies[6]!, a.moves[6])).toBe('Был мат в 1 ход');

    // Проведение пешки в наказании.
    const promoFen = '4k3/8/8/8/8/8/5p2/4K3 w - - 0 1';
    const gp = buildReviewGame('promo', ['e1d2', 'f2f1q'], '0-1', 'resign', promoFen);
    const ap = fakeAnalysis(gp, [
      { cls: 'blunder', cp: -900, best: 'e1f2' },
      { cls: 'best', cp: -900, best: 'f2f1q' },
    ]);
    const pp = punishmentOf(gp.plies[0]!, ap.moves[0], ap.moves[1]);
    expect(pp?.kind).toBe('capture');
    expect(pp?.reason).toBe('Соперник проводит ферзя (f1=Q)');
  });

  it('вынужденный ход и случай без надёжного объяснения (нет выдуманных мотивов)', () => {
    const g = scholarGame();
    const a = scholarAnalysis(g);
    const forced = plyVerdict(g.plies[3]!, { ...a.moves[3]!, classification: 'forced' })!;
    expect(forced.arrow).toBeNull();
    expect(verdictNote(forced)).toBe('Единственный возможный ход в позиции');

    // Тихая неточность без мата и без выигрыша материала: betterNoteOf возвращает null.
    const quiet = { ...a.moves[0]!, classification: 'inaccuracy' as const, bestMove: 'd2d4', bestLine: ['d2d4'] };
    expect(betterNoteOf(g.plies[0]!, quiet)).toBeNull();
    // При отсутствии следующей позиции punishmentOf возвращает null (только оценка и лучший ход).
    expect(punishmentOf(g.plies[0]!, quiet, undefined)).toBeNull();
  });
});
