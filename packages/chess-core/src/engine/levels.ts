// Уровни ИИ (docs/contract.md §5): AiLevel 1–8 → параметры Stockfish. Таблица продублирована
// в packages/chess-core/README.md — меняются вместе.
import type { AiLevel } from '@chess/contract';

export interface AiLevelParams {
  /** UCI-опция `Skill Level` (0–20): чем ниже, тем чаще движок сознательно берёт не лучший ход. */
  skill: number;
  /** Предел глубины `go depth`. */
  depth: number;
  /** Предел времени `go movetime`, мс. Срабатывает тот предел, что раньше. */
  movetimeMs: number;
  /**
   * Вероятность сыграть случайный легальный ход вместо хода движка. Даже `Skill Level 0`
   * у Stockfish не зевает фигуры, а уровень 1 должен проигрывать новичку.
   */
  randomMoveChance: number;
}

export const AI_LEVEL_PARAMS: Readonly<Record<AiLevel, Readonly<AiLevelParams>>> = {
  1: { skill: 0, depth: 1, movetimeMs: 50, randomMoveChance: 0.6 },
  2: { skill: 1, depth: 2, movetimeMs: 80, randomMoveChance: 0.3 },
  3: { skill: 3, depth: 3, movetimeMs: 120, randomMoveChance: 0.1 },
  4: { skill: 6, depth: 5, movetimeMs: 200, randomMoveChance: 0 },
  5: { skill: 9, depth: 7, movetimeMs: 300, randomMoveChance: 0 },
  6: { skill: 12, depth: 9, movetimeMs: 500, randomMoveChance: 0 },
  7: { skill: 16, depth: 12, movetimeMs: 800, randomMoveChance: 0 },
  8: { skill: 20, depth: 18, movetimeMs: 1200, randomMoveChance: 0 },
};
