import { describe, expect, it } from 'vitest';
import { START_FEN, createGame, materialOf } from '../src/index';

function fenAfter(...moves: string[]): string {
  const g = createGame();
  for (const m of moves) expect(g.move(m), m).not.toBeNull();
  return g.fen();
}

describe('materialOf', () => {
  it('начальная позиция — ничего не взято, перевеса нет', () => {
    expect(materialOf(START_FEN)).toEqual({ captured: { w: [], b: [] }, advantage: { w: 0, b: 0 } });
  });

  it('взятие пешки: у взявшего пешка и +1', () => {
    const m = materialOf(fenAfter('e2e4', 'd7d5', 'e4d5'));
    expect(m.captured).toEqual({ w: ['p'], b: [] });
    expect(m.advantage).toEqual({ w: 1, b: 0 });
  });

  it('размен: фигуры у обоих, перевес по разнице', () => {
    // 1.e4 d5 2.exd5 Qxd5 3.Nc3 Qxg2?? 4.Bxg2 — белые взяли пешку и ферзя, чёрные — две пешки.
    const m = materialOf(fenAfter('e2e4', 'd7d5', 'e4d5', 'd8d5', 'b1c3', 'd5g2', 'f1g2'));
    expect(m.captured).toEqual({ w: ['p', 'q'], b: ['p', 'p'] });
    expect(m.advantage).toEqual({ w: 8, b: 0 });
  });

  it('фигуры идут от пешек к ферзю', () => {
    const m = materialOf('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
    expect(m.captured.w).toEqual(['p', 'p', 'p', 'p', 'p', 'p', 'p', 'p', 'n', 'n', 'b', 'b', 'r', 'r', 'q']);
    expect(m.captured.b).toEqual(m.captured.w);
    expect(m.advantage).toEqual({ w: 0, b: 0 });
  });

  it('превращение: пешка не считается взятой, перевес растёт', () => {
    // У белых 7 пешек и 2 ферзя, у чёрных не хватает пешки.
    const m = materialOf('rnbqkbnQ/ppppppp1/8/8/8/8/PPPPPPP1/RNBQKBNR b KQq - 0 1');
    expect(m.captured.b).toEqual([]);
    expect(m.captured.w).toEqual(['p', 'r']);
    expect(m.advantage).toEqual({ w: 14, b: 0 });
  });

  it('перевес чёрных показывается у чёрных', () => {
    const m = materialOf('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/R1BQKBNR w KQkq - 0 1');
    expect(m.captured).toEqual({ w: [], b: ['n'] });
    expect(m.advantage).toEqual({ w: 0, b: 3 });
  });

  it('нестандартная начальная позиция — взятое считается от неё', () => {
    const initial = '4k3/pp6/8/8/8/8/PP6/4K3 w - - 0 1';
    const m = materialOf('4k3/p7/8/8/8/8/PP6/4K3 b - - 0 1', initial);
    expect(m.captured).toEqual({ w: ['p'], b: [] });
    expect(m.advantage).toEqual({ w: 1, b: 0 });
  });
});
