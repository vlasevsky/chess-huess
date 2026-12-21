import type { Color, Eval, MoveClass } from '@chess/contract';
import { describe, expect, it } from 'vitest';
import { classifyMove, type MoveContext } from '../src';

interface RefCase {
  name: string;
  before: Eval;
  after: Eval;
  color: Color;
  ctx: MoveContext;
  expected: MoveClass;
}

const cp = (value: number): Eval => ({ type: 'cp', value });
const mate = (value: number): Eval => ({ type: 'mate', value });

/** 33 эталонные позиции по всем 11 классам ходов (CHE-98). */
const CASES: readonly RefCase[] = [
  // 1. book (4 кейса)
  { name: 'book #1: 1.e4', before: cp(20), after: cp(25), color: 'w', ctx: { isBook: true, isBest: true }, expected: 'book' },
  { name: 'book #2: 1...e5', before: cp(25), after: cp(20), color: 'b', ctx: { isBook: true }, expected: 'book' },
  { name: 'book #3: 2.Nf3', before: cp(20), after: cp(30), color: 'w', ctx: { isBook: true }, expected: 'book' },
  { name: 'book #4: 3.Bc4 Итальянская', before: cp(25), after: cp(15), color: 'w', ctx: { isBook: true }, expected: 'book' },

  // 2. forced (3 кейса)
  { name: 'forced #1: шах с 1 ходом', before: cp(-100), after: cp(-110), color: 'w', ctx: { onlyMove: true }, expected: 'forced' },
  { name: 'forced #2: единственное закрытие', before: cp(50), after: cp(50), color: 'b', ctx: { legalMoveCount: 1 }, expected: 'forced' },
  { name: 'forced #3: единственный ход королём', before: cp(-400), after: cp(-420), color: 'w', ctx: { onlyMove: true, isBest: true }, expected: 'forced' },

  // 3. brilliant (3 кейса)
  { name: 'brilliant #1: жертва ферзя с сохранением перевеса', before: cp(60), after: cp(70), color: 'w', ctx: { isBest: true, isSacrifice: true }, expected: 'brilliant' },
  { name: 'brilliant #2: жертва ладьи в равной позиции', before: cp(-20), after: cp(-80), color: 'b', ctx: { isBest: true, isSacrifice: true }, expected: 'brilliant' },
  { name: 'brilliant #3: жертва слона на h7', before: cp(120), after: cp(140), color: 'w', ctx: { isSacrifice: true }, expected: 'brilliant' },

  // 4. great (3 кейса)
  { name: 'great #1: единственная защита от поражения', before: cp(0), after: cp(0), color: 'w', ctx: { isBest: true, secondBestEp: 0.2 }, expected: 'great' },
  { name: 'great #2: единственный выигрывающий ход', before: cp(300), after: cp(300), color: 'w', ctx: { isBest: true, secondBestEp: 0.5 }, expected: 'great' },
  { name: 'great #3: единственная защита за чёрных', before: cp(-10), after: cp(-15), color: 'b', ctx: { isBest: true, secondBestEp: 0.25 }, expected: 'great' },

  // 5. best (3 кейса)
  { name: 'best #1: лучший ход белых в равной позиции', before: cp(20), after: cp(20), color: 'w', ctx: { isBest: true }, expected: 'best' },
  { name: 'best #2: лучший ход чёрных в эндшпиле', before: cp(-150), after: cp(-160), color: 'b', ctx: { isBest: true }, expected: 'best' },
  { name: 'best #3: мат в 1', before: mate(1), after: mate(1), color: 'w', ctx: { isBest: true }, expected: 'best' },

  // 6. excellent (3 кейса)
  { name: 'excellent #1: потеря 0.01 EP', before: cp(40), after: cp(30), color: 'w', ctx: { isBest: false }, expected: 'excellent' },
  { name: 'excellent #2: потеря 0.015 EP за чёрных', before: cp(-50), after: cp(-38), color: 'b', ctx: { isBest: false }, expected: 'excellent' },
  { name: 'excellent #3: точное продолжение', before: cp(100), after: cp(90), color: 'w', ctx: { isBest: false }, expected: 'excellent' },

  // 7. good (3 кейса)
  { name: 'good #1: небольшое отклонение (~0.03 EP)', before: cp(40), after: cp(5), color: 'w', ctx: { isBest: false }, expected: 'good' },
  { name: 'good #2: спокойный ход чёрных (~0.04 EP)', before: cp(-40), after: cp(0), color: 'b', ctx: { isBest: false }, expected: 'good' },
  { name: 'good #3: плановый ход белых', before: cp(80), after: cp(45), color: 'w', ctx: { isBest: false }, expected: 'good' },

  // 8. inaccuracy (3 кейса)
  { name: 'inaccuracy #1: потеря ~0.07 EP', before: cp(50), after: cp(-30), color: 'w', ctx: { isBest: false }, expected: 'inaccuracy' },
  { name: 'inaccuracy #2: потеря ~0.08 EP за чёрных', before: cp(-60), after: cp(30), color: 'b', ctx: { isBest: false }, expected: 'inaccuracy' },
  { name: 'inaccuracy #3: потеря ~0.06 EP', before: cp(100), after: cp(20), color: 'w', ctx: { isBest: false }, expected: 'inaccuracy' },

  // 9. mistake (3 кейса)
  { name: 'mistake #1: потеря ~0.14 EP', before: cp(50), after: cp(-110), color: 'w', ctx: { isBest: false }, expected: 'mistake' },
  { name: 'mistake #2: потеря ~0.16 EP за чёрных', before: cp(-40), after: cp(140), color: 'b', ctx: { isBest: false }, expected: 'mistake' },
  { name: 'mistake #3: потеря ~0.12 EP', before: cp(80), after: cp(-60), color: 'w', ctx: { isBest: false }, expected: 'mistake' },

  // 10. miss (2 кейса)
  { name: 'miss #1: упущенный мат в 2 после ошибки соперника', before: mate(2), after: cp(100), color: 'w', ctx: { isBest: false, prevOpponentLoss: 0.25 }, expected: 'miss' },
  { name: 'miss #2: упущенный выигрыш фигуры после зевка соперника', before: cp(400), after: cp(20), color: 'w', ctx: { isBest: false, prevOpponentLoss: 0.3 }, expected: 'miss' },

  // 11. blunder (3 кейса)
  { name: 'blunder #1: зевок ферзя', before: cp(20), after: cp(-500), color: 'w', ctx: { isBest: false }, expected: 'blunder' },
  { name: 'blunder #2: зевок мата в 1', before: cp(0), after: mate(-1), color: 'w', ctx: { isBest: false }, expected: 'blunder' },
  { name: 'blunder #3: грубый зевок за чёрных', before: cp(-30), after: cp(450), color: 'b', ctx: { isBest: false }, expected: 'blunder' },
];

describe('Эталонный набор классификации — 33 позиции (CHE-98)', () => {
  it('содержит не меньше 30 позиций и покрывает все 11 классов', () => {
    expect(CASES.length).toBeGreaterThanOrEqual(30);
    expect(new Set(CASES.map((c) => c.expected)).size).toBe(11);
  });

  for (const c of CASES) {
    it(`${c.name} → ${c.expected}`, () => {
      expect(classifyMove(c.before, c.after, c.color, c.ctx)).toBe(c.expected);
    });
  }
});
