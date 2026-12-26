import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { START_FEN, countPlies, createGame, isValidFen, movesFromPgn, nextPly, type ChessGame } from '../src/index';

interface Fixtures {
  positions: { name: string; fen: string; legalMoves: string[]; status: unknown }[];
  games: { name: string; moves: string[]; san: string[]; finalFen: string; status: unknown }[];
  illegal: { name: string; fen: string; uci: string }[];
}
const fx: Fixtures = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../../fixtures/positions.json', import.meta.url)), 'utf8'),
);

function perft(g: ChessGame, depth: number): number {
  if (depth === 0) return 1;
  let n = 0;
  for (const m of g.legalMoves()) {
    g.move(m.uci);
    n += perft(g, depth - 1);
    g.undo();
  }
  return n;
}

describe('общие фикстуры fixtures/positions.json', () => {
  it.each(fx.positions.map((p) => [p.name, p] as const))('позиция: %s', (_, p) => {
    const g = createGame(p.fen);
    expect(g.legalMoves().map((m) => m.uci).sort()).toEqual(p.legalMoves);
    expect(g.status()).toEqual(p.status);
  });

  it.each(fx.games.map((x) => [x.name, x] as const))('партия: %s', (_, x) => {
    const g = createGame();
    const sans = x.moves.map((u, i) => {
      const m = g.move(u);
      expect(m, `ход ${u}`).not.toBeNull();
      expect(m!.ply).toBe(i + 1);
      return m!.san;
    });
    expect(sans).toEqual(x.san);
    expect(g.fen()).toBe(x.finalFen);
    expect(g.status()).toEqual(x.status);
  });

  it.each(fx.illegal.map((x) => [x.name, x] as const))('нелегальный ход: %s', (_, x) => {
    const g = createGame(x.fen);
    expect(g.move(x.uci)).toBeNull();
    expect(g.fen()).toBe(x.fen);
  });
});

// perft на chess.js медленный: на раннере GitHub глубина 3 идёт ~5.5 с, дефолт vitest 5 с.
describe('perft', { timeout: 30_000 }, () => {
  it('стартовая позиция, глубина 3 = 8902', () => {
    expect(perft(createGame(), 3)).toBe(8902);
  });
  it('kiwipete, глубина 2 = 2039', () => {
    expect(perft(createGame(fx.positions[1]!.fen), 2)).toBe(2039);
  });
});

describe('ChessGame', () => {
  it('legalMoves(square) фильтрует по клетке и отдаёт превращения отдельно', () => {
    expect(createGame().legalMoves('g1').map((m) => m.uci).sort()).toEqual(['g1f3', 'g1h3']);
    const promo = createGame('8/P6k/8/8/8/8/6Kp/8 w - - 0 1').legalMoves('a7');
    expect(promo.map((m) => m.promotion).sort()).toEqual(['b', 'n', 'q', 'r']);
    expect(promo.find((m) => m.promotion === 'n')?.san).toBe('a8=N');
  });

  it('move возвращает Move из контракта', () => {
    const g = createGame();
    const m = g.move('e2e4')!;
    expect(m).toMatchObject({ gameId: '', ply: 1, san: 'e4', uci: 'e2e4', clockMs: null });
    expect(m.fenAfter).toBe(g.fen());
    expect(g.turn()).toBe('b');
    expect(g.move('e7e5')!.ply).toBe(2);
  });

  it('превращение в коня', () => {
    const g = createGame('8/P6k/8/8/8/8/6Kp/8 w - - 0 1');
    expect(g.move('a7a8n')!.san).toBe('a8=N');
  });

  it('undo откатывает ход', () => {
    const g = createGame();
    g.move('e2e4');
    g.undo();
    expect(g.fen()).toBe(START_FEN);
  });

  it('pgn содержит ходы', () => {
    const g = createGame();
    g.move('e2e4');
    g.move('e7e5');
    expect(g.pgn()).toContain('1. e4 e5');
  });

  it('nextPly и isValidFen', () => {
    expect(nextPly(START_FEN)).toBe(1);
    expect(nextPly('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1')).toBe(2);
    expect(nextPly('rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8')).toBe(15);
    expect(isValidFen(START_FEN)).toBe(true);
    expect(isValidFen('nonsense')).toBe(false);
  });
});

describe('movesFromPgn: партия из `Game.pgn` сервера', () => {
  /** Как `ChessRules.movetext` на сервере. */
  const movetext = (sans: string[]) => sans.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${s}` : s)).join(' ');

  it.each(fx.games.map((g) => [g.name, g] as const))('%s', (_, g) => {
    const text = movetext(g.san);
    expect(movesFromPgn(text)).toEqual(g.moves);
    expect(movesFromPgn(text, START_FEN, 2)).toEqual(g.moves.slice(0, 2));
    expect(countPlies(text)).toBe(g.moves.length);
  });

  it('пустая партия и мусор', () => {
    expect(movesFromPgn('')).toEqual([]);
    expect(countPlies('')).toBe(0);
    expect(movesFromPgn('1. e4 xx 2. Nf3')).toEqual(['e2e4']);
    expect(movesFromPgn('1... e5', 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1')).toEqual(['e7e5']);
  });
});

describe('exposesKing: ход, после которого король под шахом (CHE-282)', () => {
  it('связка, взятие на проходе и поля короля; позиция не меняется', () => {
    const pinned = createGame('4r2k/8/8/8/8/8/P3B3/4K3 w - - 0 1');
    const fen = pinned.fen();
    expect(pinned.exposesKing('e2')).toBe(true);
    expect(pinned.exposesKing('e2', 'd3')).toBe(true);
    expect(pinned.exposesKing('e2', 'e4')).toBe(false); // слон так не ходит
    expect(pinned.exposesKing('a2')).toBe(false);
    expect(pinned.exposesKing('e8')).toBe(false); // чужая фигура
    expect(pinned.exposesKing('e5')).toBe(false); // пусто
    expect(pinned.fen()).toBe(fen);
    expect(createGame('7k/8/8/K2pP2r/8/8/8/8 w - d6 0 2').exposesKing('e5', 'd6')).toBe(true);
    const king = createGame('3r3k/8/8/8/8/8/8/4K3 w - - 0 1');
    expect(king.exposesKing('e1', 'd1')).toBe(true);
    expect(king.exposesKing('e1', 'f1')).toBe(false); // ход легален
    expect(king.exposesKing('e1', 'e3')).toBe(false);
  });

  it('pieceAt: цвет и вид, пустая клетка — null', () => {
    expect(createGame().pieceAt('d8')).toEqual({ color: 'b', kind: 'q' });
    expect(createGame().pieceAt('d4')).toBeNull();
  });
});
