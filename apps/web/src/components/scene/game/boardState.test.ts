import { describe, expect, it } from 'vitest';
import { applyUci, initialPieces, type BoardPiece } from './boardState';
import { DEMO_MOVES } from './demoGame';

const at = (pieces: BoardPiece[], square: string) => pieces.find((p) => p.square === square);

describe('boardState', () => {
  it('начальная расстановка: 32 фигуры, короли на e1/e8', () => {
    const pieces = initialPieces();
    expect(pieces).toHaveLength(32);
    expect(at(pieces, 'e1')).toMatchObject({ color: 'w', kind: 'k' });
    expect(at(pieces, 'd8')).toMatchObject({ color: 'b', kind: 'q' });
    expect(new Set(pieces.map((p) => p.id)).size).toBe(32);
  });

  it('новое поколение даёт новые id (фигуры пересоздаются с анимацией появления)', () => {
    expect(initialPieces(1)[0]?.id).not.toBe(initialPieces(0)[0]?.id);
  });

  it('обычный ход сохраняет id фигуры', () => {
    const before = initialPieces();
    const pawn = at(before, 'e2');
    const { pieces, moved, captured } = applyUci(before, 'e2e4');
    expect(at(pieces, 'e4')?.id).toBe(pawn?.id);
    expect(moved).toEqual([pawn?.id]);
    expect(captured).toBeNull();
  });

  it('взятие убирает фигуру соперника', () => {
    let pieces = initialPieces();
    for (const uci of ['e2e4', 'd7d5']) pieces = applyUci(pieces, uci).pieces;
    const res = applyUci(pieces, 'e4d5');
    expect(res.captured).toMatchObject({ color: 'b', kind: 'p' });
    expect(res.pieces).toHaveLength(31);
  });

  it('длинная рокировка двигает и ладью', () => {
    const pieces: BoardPiece[] = [
      { id: 'k', color: 'w', kind: 'k', square: 'e1' },
      { id: 'r', color: 'w', kind: 'r', square: 'a1' },
    ];
    const res = applyUci(pieces, 'e1c1');
    expect(at(res.pieces, 'd1')?.id).toBe('r');
    expect(res.moved).toEqual(['k', 'r']);
  });

  it('взятие на проходе и превращение', () => {
    const ep = applyUci(
      [
        { id: 'w', color: 'w', kind: 'p', square: 'e5' },
        { id: 'b', color: 'b', kind: 'p', square: 'd5' },
      ],
      'e5d6',
    );
    expect(ep.captured?.id).toBe('b');
    const promo = applyUci([{ id: 'p', color: 'w', kind: 'p', square: 'a7' }], 'a7a8q');
    expect(at(promo.pieces, 'a8')).toMatchObject({ id: 'p', kind: 'q' });
  });

  it('ход с пустой клетки — ошибка', () => {
    expect(() => applyUci(initialPieces(), 'e4e5')).toThrow();
  });

  it('демо-партия проигрывается целиком и кончается матом ладьёй на d8', () => {
    let pieces = initialPieces();
    for (const [uci] of DEMO_MOVES) pieces = applyUci(pieces, uci).pieces;
    expect(at(pieces, 'd8')).toMatchObject({ color: 'w', kind: 'r' });
    expect(at(pieces, 'e8')).toMatchObject({ color: 'b', kind: 'k' });
    expect(DEMO_MOVES.at(-1)?.[1]).toBe('Rd8#');
  });
});
