// Уровни ИИ (docs/contract.md §5): AiLevel 1–5 → параметры Stockfish. Таблица продублирована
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
  2: { skill: 3, depth: 3, movetimeMs: 120, randomMoveChance: 0.1 },
  3: { skill: 8, depth: 6, movetimeMs: 300, randomMoveChance: 0 },
  4: { skill: 14, depth: 10, movetimeMs: 700, randomMoveChance: 0 },
  5: { skill: 20, depth: 18, movetimeMs: 1200, randomMoveChance: 0 },
};
