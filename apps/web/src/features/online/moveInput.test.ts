import { createGame } from '@chess/chess-core';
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

  it('клик мимо, повторный клик и чужая очередь снимают выбор', () => {
    const g = createGame();
    const sel = clickSquare(g, 'w', EMPTY_INPUT, 'e2');
    expect(clickSquare(g, 'w', sel.input, 'e5').kind).toBe('clear');
    expect(clickSquare(g, 'w', sel.input, 'e2').kind).toBe('clear');
    expect(clickSquare(g, 'b', EMPTY_INPUT, 'e7').kind).toBe('clear');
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
