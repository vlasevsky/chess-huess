import { createGame, type ChessGame } from '@chess/chess-core';
import { describe, expect, it } from 'vitest';
import { PUZZLES_DB } from './puzzlesDb';

/** Мат не позже чем за `n` ходов при любой защите. Перебирает только шахи: во всех задачах базы мат шахами. */
function forcesMate(g: ChessGame, n: number): boolean {
  return g.legalMoves().some((m) => /[+#]$/.test(m.san) && mateAfter(g, m.uci, n));
}

/** После хода `uci` мат форсирован: сразу или в `n - 1` ход на любой ответ. */
function mateAfter(g: ChessGame, uci: string, n: number): boolean {
  if (!g.move(uci)) return false;
  let ok = g.status().reason === 'checkmate';
  if (!ok && n > 1 && !g.status().over) {
    ok = g.legalMoves().every((r) => {
      g.move(r.uci);
      const mate = forcesMate(g, n - 1);
      g.undo();
      return mate;
    });
  }
  g.undo();
  return ok;
}

describe('PUZZLES_DB — математическая проверка всех задач', () => {
  for (const p of PUZZLES_DB) {
    it(`${p.id} (${p.difficulty}): ${p.title} — все ходы легальны и заканчиваются матом`, () => {
      const g = createGame(p.fen);
      expect(g.turn()).toBe(p.side);
      const expectedPlies = p.difficulty === 'easy' ? 1 : p.difficulty === 'medium' ? 3 : 5;
      expect(p.solution).toHaveLength(expectedPlies);

      for (let i = 0; i < p.solution.length; i++) {
        const uci = p.solution[i]!;
        const mv = g.move(uci);
        expect(mv, `${p.id} ply ${i + 1} (${uci}) должен быть легальным`).not.toBeNull();
        if (i < p.solution.length - 1) {
          expect(g.status().over, `${p.id} не должен заканчиваться раньше последнего хода`).toBe(false);
        }
      }
      expect(g.status().reason, `${p.id} должен заканчиваться матом`).toBe('checkmate');
    });

    it(`${p.id}: позиция возможна, мат форсирован при любой защите и не короче заявленного`, () => {
      // Сторона, которая только что ходила, не может стоять под шахом.
      const [board, turn] = p.fen.split(' ');
      const flipped = createGame(`${board} ${turn === 'w' ? 'b' : 'w'} - - 0 1`);
      expect(flipped.status().inCheck, 'соперник под шахом при ходе игрока').toBe(false);

      const g = createGame(p.fen);
      const n = (p.solution.length + 1) / 2;
      if (n > 1) expect(forcesMate(g, n - 1), 'есть мат короче').toBe(false);
      for (let i = 0; i < p.solution.length; i++) {
        if (i % 2 === 0) expect(mateAfter(g, p.solution[i]!, n - i / 2), `ход ${p.solution[i]} не форсирует мат`).toBe(true);
        g.move(p.solution[i]!);
      }
    });
  }
});
