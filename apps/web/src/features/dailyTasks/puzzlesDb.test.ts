import { createGame, type ChessGame } from '@chess/chess-core';
import type { Color } from '@chess/contract';
import { describe, expect, it } from 'vitest';
import { goalText, isMatePuzzle, TASK_DIFFICULTIES, type TaskDifficulty } from './puzzlesDb';
import { PUZZLES_DB } from './puzzlesData';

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

/** Сколько ходов может сделать игрок (CHE-187). */
const PLAYER_MOVES: Record<TaskDifficulty, readonly number[]> = { easy: [1], medium: [1, 2], hard: [2] };

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };

/** Перевес стороны в материале, в пешках. */
function material(fen: string, side: Color): number {
  let sum = 0;
  for (const ch of fen.split(' ')[0]!) {
    const v = VALUE[ch.toLowerCase()] ?? 0;
    sum += (ch === ch.toUpperCase()) === (side === 'w') ? v : -v;
  }
  return sum;
}

describe('PUZZLES_DB — проверка всех задач', () => {
  it('на каждую сложность не меньше 50 разных задач, есть и маты, и выигрыш, за белых и за чёрных', () => {
    expect(new Set(PUZZLES_DB.map((p) => p.id)).size).toBe(PUZZLES_DB.length);
    expect(new Set(PUZZLES_DB.map((p) => p.fen)).size).toBe(PUZZLES_DB.length);
    for (const { id } of TASK_DIFFICULTIES) {
      const pool = PUZZLES_DB.filter((p) => p.difficulty === id);
      expect(pool.length).toBeGreaterThanOrEqual(50);
      expect(new Set(pool.map(isMatePuzzle)).size).toBe(2);
      expect(new Set(pool.map((p) => p.side)).size).toBe(2);
    }
  });

  for (const p of PUZZLES_DB) {
    it(`${p.id}: ${p.title} — позиция возможна, решение легально и кончается ходом игрока`, () => {
      // Сторона, которая только что ходила, не может стоять под шахом.
      const [board, turn] = p.fen.split(' ');
      const flipped = createGame(`${board} ${turn === 'w' ? 'b' : 'w'} - - 0 1`);
      expect(flipped.status().inCheck, 'соперник под шахом при ходе игрока').toBe(false);

      const g = createGame(p.fen);
      expect(g.turn()).toBe(p.side);
      expect(p.solution.length % 2).toBe(1);
      expect(PLAYER_MOVES[p.difficulty]).toContain((p.solution.length + 1) / 2);
      p.solution.forEach((uci, i) => {
        expect(g.status().over, `партия кончилась до хода ${i + 1}`).toBe(false);
        expect(g.move(uci), `ход ${i + 1} (${uci}) должен быть легальным`).not.toBeNull();
      });
    });

    if (isMatePuzzle(p)) {
      it(`${p.id}: мат форсирован при любой защите`, () => {
        const g = createGame(p.fen);
        const n = (p.solution.length + 1) / 2;
        expect(goalText(p)).toMatch(/^Поставьте мат за (белых|чёрных)$/);
        const moves = p.solution.map((uci) => g.move(uci)!.san);
        // Тихие ходы перебором одних шахов не проверить, а мат от 4 ходов перебирать слишком долго: их держит проверка движком.
        if (n > 3 || moves.some((san, i) => i % 2 === 0 && !/[+#]$/.test(san))) return;
        const h = createGame(p.fen);
        for (let i = 0; i < p.solution.length; i++) {
          if (i % 2 === 0) expect(mateAfter(h, p.solution[i]!, n - i / 2), `ход ${p.solution[i]} не форсирует мат`).toBe(true);
          h.move(p.solution[i]!);
        }
      });
    } else {
      it(`${p.id}: решение выигрывает материал или объяснено`, () => {
        const g = createGame(p.fen);
        for (const uci of p.solution) g.move(uci);
        const won = material(g.fen(), p.side) - material(p.fen, p.side);
        expect(won >= 2 || !!p.note, `выиграно ${won}`).toBe(true);
        expect(goalText(p)).toBe(`Найдите сильнейшее продолжение за ${p.side === 'w' ? 'белых' : 'чёрных'}`);
      });
    }
  }
});
