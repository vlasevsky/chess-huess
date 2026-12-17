// Ручная проверка силы уровней (долго, в CI не запускается):
//   ENGINE_STRENGTH=1 pnpm --filter @chess/chess-core test -- engine.strength
import type { AiLevel, UCI } from '@chess/contract';
import { afterAll, describe, expect, it } from 'vitest';
import { createGame, type ChessGame } from '../src/index';
import { createNodeEngine } from '../src/node';

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/**
 * «Новичок»: ставит мат в 1, если видит; иначе берёт самую ценную фигуру, которую можно взять,
 * не глядя на защиту; иначе случайный ход. Зевает фигуры и не видит ответных ударов.
 */
function novice(g: ChessGame, rnd: () => number): UCI {
  const moves = g.legalMoves();
  for (const m of moves) {
    g.move(m.uci);
    const mate = g.status().reason === 'checkmate';
    g.undo();
    if (mate) return m.uci;
  }
  const board = createGame(g.fen());
  let best: UCI | null = null;
  let bestVal = 0;
  for (const m of moves) {
    const piece = pieceAt(board.fen(), m.to);
    const v = piece ? VALUE[piece.toLowerCase()]! : 0;
    if (v > bestVal) {
      bestVal = v;
      best = m.uci;
    }
  }
  return best ?? moves[Math.floor(rnd() * moves.length)]!.uci;
}

function pieceAt(fen: string, sq: string): string | null {
  const rows = fen.split(' ')[0]!.split('/');
  const row = rows[8 - Number(sq[1])]!;
  let file = 0;
  for (const ch of row) {
    if (/\d/.test(ch)) file += Number(ch);
    else {
      if (file === sq.charCodeAt(0) - 97) return ch;
      file++;
    }
  }
  return null;
}

function mulberry(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Player = AiLevel | 'novice';

describe.runIf(process.env.ENGINE_STRENGTH)('сила уровней ИИ', () => {
  const rnd = mulberry(42);
  const engine = createNodeEngine({ random: rnd });
  afterAll(() => engine.dispose());

  /** Очки первого игрока (1 / 0.5 / 0) за партию; ход белых у `white`. */
  async function play(white: Player, black: Player): Promise<number> {
    const g = createGame();
    for (let ply = 0; ply < 200; ply++) {
      const st = g.status();
      if (st.over) break;
      const p = g.turn() === 'w' ? white : black;
      const mv = p === 'novice' ? novice(g, rnd) : await engine.bestMove(g.fen(), p);
      expect(g.move(mv)).not.toBeNull();
    }
    const { result } = g.status();
    return result === '1-0' ? 1 : result === '0-1' ? 0 : 0.5;
  }

  async function match(a: Player, b: Player, games: number): Promise<number> {
    let pts = 0;
    const wdl = [0, 0, 0];
    for (let i = 0; i < games; i++) {
      const r = i % 2 === 0 ? await play(a, b) : 1 - (await play(b, a));
      pts += r;
      wdl[r === 1 ? 0 : r === 0.5 ? 1 : 2]!++;
    }
    process.stdout.write(`\n[strength] ${String(a)} vs ${String(b)}: ${pts}/${games} (+${wdl[0]} =${wdl[1]} -${wdl[2]})\n`);
    return pts;
  }

  it('уровень 1 проигрывает «новичку»', async () => {
    expect(await match('novice', 1, 10)).toBeGreaterThan(5);
  }, 600_000);

  it('уровень 3 обыгрывает «новичка»', async () => {
    expect(await match(3, 'novice', 6)).toBeGreaterThan(3);
  }, 600_000);

  it('уровень 5 обыгрывает уровень 3 и не проигрывает «новичку»', async () => {
    expect(await match(5, 3, 4)).toBeGreaterThan(2);
    expect(await match(5, 'novice', 4)).toBe(4);
  }, 900_000);
});
