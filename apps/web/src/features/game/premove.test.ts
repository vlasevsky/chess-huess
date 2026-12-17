import { createGame } from '@chess/chess-core';
import { describe, expect, it } from 'vitest';
import { clickPremove, NO_PREMOVE_INPUT, premoveTargets, resolvePremove } from './premove';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const sorted = (a: string[]) => [...a].sort();

describe('premoveTargets: цели по геометрии', () => {
  it('пешка: вперёд на 1 и 2 со стартовой, обе диагонали даже в пустые клетки', () => {
    expect(sorted(premoveTargets(START, 'e2', 'w'))).toEqual(['d3', 'e3', 'e4', 'f3']);
    expect(sorted(premoveTargets(START, 'a7', 'b'))).toEqual(['a5', 'a6', 'b6']);
  });

  it('слон и ферзь — лучи до края, сквозь свои фигуры', () => {
    const t = premoveTargets(START, 'c1', 'w');
    expect(t).toContain('h6');
    expect(t).toContain('d2'); // своя пешка: её могут съесть к моменту хода
    expect(premoveTargets(START, 'd1', 'w')).toHaveLength(21);
  });

  it('конь — прыжки внутри доски, включая клетки своих фигур', () => {
    expect(sorted(premoveTargets(START, 'g1', 'w'))).toEqual(['e2', 'f3', 'h3']);
  });

  it('король: соседние клетки и рокировка, пока есть право', () => {
    expect(premoveTargets(START, 'e1', 'w')).toEqual(expect.arrayContaining(['c1', 'g1', 'd1', 'f2']));
    const noRights = START.replace('KQkq', 'kq');
    expect(premoveTargets(noRights, 'e1', 'w')).not.toContain('g1');
  });

  it('чужая фигура и пустая клетка — целей нет', () => {
    expect(premoveTargets(START, 'e7', 'w')).toEqual([]);
    expect(premoveTargets(START, 'e4', 'w')).toEqual([]);
  });
});

describe('clickPremove', () => {
  it('выбор своей фигуры → клик в цель ставит предход', () => {
    const a = clickPremove(START, 'w', NO_PREMOVE_INPUT, null, 'e2');
    expect(a.input.selected).toBe('e2');
    expect(a.premove).toBeNull();
    const b = clickPremove(START, 'w', a.input, a.premove, 'e4');
    expect(b).toEqual({ input: NO_PREMOVE_INPUT, premove: ['e2', 'e4'] });
  });

  it('новый предход перезаписывает старый', () => {
    const a = clickPremove(START, 'w', NO_PREMOVE_INPUT, ['e2', 'e4'], 'g1');
    expect(a.premove).toEqual(['e2', 'e4']);
    expect(clickPremove(START, 'w', a.input, a.premove, 'f3').premove).toEqual(['g1', 'f3']);
  });

  it('клик мимо (пусто, чужая фигура, не цель) отменяет предход и выбор', () => {
    expect(clickPremove(START, 'w', NO_PREMOVE_INPUT, ['e2', 'e4'], 'e5')).toEqual({ input: NO_PREMOVE_INPUT, premove: null });
    expect(clickPremove(START, 'w', NO_PREMOVE_INPUT, ['e2', 'e4'], 'e7').premove).toBeNull();
    const sel = clickPremove(START, 'w', NO_PREMOVE_INPUT, null, 'g1').input;
    expect(clickPremove(START, 'w', sel, ['e2', 'e4'], 'g4').premove).toBeNull();
  });

  it('повторный клик по выбранной фигуре снимает только выбор', () => {
    const sel = clickPremove(START, 'w', NO_PREMOVE_INPUT, ['e2', 'e4'], 'g1').input;
    expect(clickPremove(START, 'w', sel, ['e2', 'e4'], 'g1')).toEqual({ input: NO_PREMOVE_INPUT, premove: ['e2', 'e4'] });
  });
});

describe('resolvePremove', () => {
  it('легальный предход → UCI', () => {
    const g = createGame();
    g.move('e2e4');
    g.move('e7e5');
    expect(resolvePremove(g, ['g1', 'f3'])).toBe('g1f3');
  });

  it('нелегальный (клетка занята своей, шах, фигура съедена) → null', () => {
    const g = createGame();
    expect(resolvePremove(g, ['c1', 'h6'])).toBeNull(); // путь закрыт своей пешкой
    const check = createGame('4k3/8/8/8/8/8/3P4/r3K3 w - - 0 1');
    expect(resolvePremove(check, ['d2', 'd4'])).toBeNull(); // король под шахом
    const eaten = createGame('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
    expect(resolvePremove(eaten, ['d2', 'd4'])).toBeNull(); // фигуры уже нет
  });

  it('пешка на последнюю горизонталь превращается в ферзя', () => {
    const g = createGame('7k/P7/8/8/8/8/8/4K3 w - - 0 1');
    expect(resolvePremove(g, ['a7', 'a8'])).toBe('a7a8q');
  });

  it('взятие по диагонали срабатывает, только если там появилась чужая фигура', () => {
    const g = createGame();
    expect(resolvePremove(g, ['e2', 'd3'])).toBeNull();
    const after = createGame('rnbqkbnr/ppp1pppp/8/8/8/3p4/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    expect(resolvePremove(after, ['e2', 'd3'])).toBe('e2d3');
  });
});
