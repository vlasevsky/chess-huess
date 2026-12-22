import { createGame } from '@chess/chess-core';
import { describe, expect, it } from 'vitest';
import { PUZZLES_DB } from './puzzlesDb';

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
  }
});
