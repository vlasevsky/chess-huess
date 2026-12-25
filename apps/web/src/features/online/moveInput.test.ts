import { createGame } from '@chess/chess-core';
import { refusalText } from '@/features/game/moveHint';
import { describe, expect, it } from 'vitest';
import { clickSquare, EMPTY_INPUT } from './moveInput';

describe('clickSquare', () => {
  it('выбор своей фигуры показывает цели', () => {
    const r = clickSquare(createGame(), 'w', EMPTY_INPUT, 'g1');
    expect(r.kind).toBe('select');
    expect(r.input).toEqual({ selected: 'g1', targets: ['f3', 'h3'] });
  });

  it('клик по цели — ход', () => {
    const g = createGame();
    const sel = clickSquare(g, 'w', EMPTY_INPUT, 'e2');
    expect(clickSquare(g, 'w', sel.input, 'e4')).toEqual({ kind: 'move', uci: 'e2e4', input: EMPTY_INPUT });
  });

  it('повторный клик снимает выбор, недопустимый ход — нет, чужая очередь ходов не даёт', () => {
    const g = createGame();
    const sel = clickSquare(g, 'w', EMPTY_INPUT, 'e2');
    expect(clickSquare(g, 'w', sel.input, 'e5')).toEqual({ kind: 'reject', refusal: { reason: 'square' }, input: sel.input });
    expect(clickSquare(g, 'w', sel.input, 'e2').kind).toBe('clear');
    expect(clickSquare(g, 'b', EMPTY_INPUT, 'e7')).toMatchObject({ kind: 'reject', refusal: { reason: 'wait' }, input: EMPTY_INPUT });
    expect(clickSquare(g, null, EMPTY_INPUT, 'e2').kind).toBe('clear');
  });

  it('переключение на другую свою фигуру', () => {
    const g = createGame();
    const sel = clickSquare(g, 'w', EMPTY_INPUT, 'e2');
    const r = clickSquare(g, 'w', sel.input, 'g1');
    expect(r.kind).toBe('select');
    expect(r.input.selected).toBe('g1');
  });

  it('превращение просит выбрать фигуру', () => {
    const g = createGame('8/P6k/8/8/8/8/6Kp/8 w - - 0 1');
    const sel = clickSquare(g, 'w', EMPTY_INPUT, 'a7');
    expect(sel.input.targets).toEqual(['a8']);
    expect(clickSquare(g, 'w', sel.input, 'a8')).toMatchObject({ kind: 'promote', from: 'a7', to: 'a8' });
  });
});

/** Почему хода не будет (CHE-282): выбор — фигура или null, затем клетка. */
describe('clickSquare: причина отказа', () => {
  const refuse = (fen: string | undefined, me: 'w' | 'b', selected: string | null, square: string, drop = false) => {
    const g = createGame(fen);
    const input = selected ? clickSquare(g, me, EMPTY_INPUT, selected).input : EMPTY_INPUT;
    expect(input.selected).toBe(selected);
    const before = g.fen();
    const r = clickSquare(g, me, input, square, drop);
    expect(g.fen()).toBe(before);
    if (r.kind !== 'reject') return r.kind;
    expect(r.input).toEqual(input);
    return refusalText(r.refusal);
  };
  const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
  const PIN_W = '4r2k/8/8/8/8/8/P3B3/4K3 w - - 0 1';
  const PIN_B = '4k3/p3b3/8/8/8/8/8/4R2K b - - 0 1';
  const CHECK_W = '4r2k/8/8/8/8/8/P2B4/1N2K3 w - - 0 1';

  it.each([
    ['чужая фигура, белые', undefined, 'w', null, 'e7', 'Это фигура соперника'],
    ['чужая фигура, чёрные', AFTER_E4, 'b', null, 'd1', 'Это фигура соперника'],
    ['ждём чёрных', AFTER_E4, 'w', null, 'g1', 'Сейчас ход соперника'],
    ['ждём белых', undefined, 'b', null, 'g8', 'Сейчас ход соперника'],
    ['не та клетка', undefined, 'w', 'g1', 'g3', 'Этой фигурой сюда нельзя'],
    ['не та клетка с чужой фигурой', undefined, 'w', 'g1', 'g8', 'Этой фигурой сюда нельзя'],
    ['ходов нет', undefined, 'w', null, 'a1', 'Ладье a1 некуда ходить'],
    ['ходов нет, выбрана другая', undefined, 'w', 'g1', 'c1', 'Слону c1 некуда ходить'],
    ['связка', PIN_W, 'w', null, 'e2', 'Слон e2 прикрывает короля'],
    ['связка, чёрные', PIN_B, 'b', null, 'e7', 'Слон e7 прикрывает короля'],
    ['ладья сквозь своего короля не ходит', '7k/8/8/8/8/8/8/R3K3 w - - 0 1', 'w', 'a1', 'h1', 'Этой фигурой сюда нельзя'],
    ['король под удар', '3r3k/8/8/8/8/8/8/4K3 w - - 0 1', 'w', 'e1', 'd1', 'Так король попадёт под шах'],
    ['шах: ход не спасает', CHECK_W, 'w', 'd2', 'c1', 'Так король останется под шахом'],
    ['шах: фигура не спасает', CHECK_W, 'w', null, 'a2', 'Пешка a2 не спасёт от шаха'],
    ['шах: король на линии удара', '4r2k/8/8/8/8/4K3/8/8 w - - 0 1', 'w', 'e3', 'e2', 'Так король останется под шахом'],
    // Взятие на проходе открыло бы пятую горизонталь.
    ['взятие на проходе открывает короля', '7k/8/8/K2pP2r/8/8/8/8 w - d6 0 2', 'w', 'e5', 'd6', 'Так король попадёт под шах'],
    ['рокировка через бой', '5r1k/8/8/8/8/8/8/4K2R w K - 0 1', 'w', 'e1', 'g1', 'Этой фигурой сюда нельзя'],
  ] as const)('%s', (_name, fen, me, selected, square, text) => {
    expect(refuse(fen, me, selected, square)).toBe(text);
  });

  it('бросок на свою фигуру — попытка хода, а не новый выбор', () => {
    expect(refuse(undefined, 'w', 'g1', 'e2', true)).toBe('Этой фигурой сюда нельзя');
  });

  it('пустая клетка без выбора, конец партии и наблюдатель — без подсказки', () => {
    expect(refuse(undefined, 'w', null, 'e5')).toBe('clear');
    expect(refuse('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3', 'w', null, 'a2')).toBe('clear');
    expect(clickSquare(createGame(), null, EMPTY_INPUT, 'e7').kind).toBe('clear');
  });

  it('на доске за обе стороны чужих фигур нет: подсказка говорит, чей ход', () => {
    expect(refusalText({ reason: 'theirs' }, 'w')).toBe('Сейчас ход белых');
    expect(refusalText({ reason: 'theirs' }, 'b')).toBe('Сейчас ход чёрных');
  });
});
