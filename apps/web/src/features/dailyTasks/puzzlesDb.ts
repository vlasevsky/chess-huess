import { createGame } from '@chess/chess-core';
import type { Color, FEN, PuzzleDifficulty, UCI } from '@chess/contract';
import { PUZZLES_DB } from './puzzlesData';

export type TaskDifficulty = PuzzleDifficulty;

export interface DailyPuzzle {
  id: string;
  difficulty: TaskDifficulty;
  title: string;
  fen: FEN;
  /** Последовательность UCI-ходов: [ход игрока, ответ соперника, ход игрока, ...]. Последний ход — мат или решающий перевес. */
  solution: readonly UCI[];
  /** Чей ход (сторона игрока). */
  side: Color;
  /** Рейтинг задачи на Lichess. */
  rating?: number;
  /** Почему это выигрывает, если на доске сразу не видно. Показываем после решения. */
  note?: string;
}

export interface TaskDifficultyMeta {
  id: TaskDifficulty;
  label: string;
  stars: number;
  subtitle: string;
  reward: number;
  recommended?: boolean;
  avatar: string;
  rewardImg: string;
}

export const TASK_DIFFICULTIES: readonly TaskDifficultyMeta[] = [
  {
    id: 'easy',
    label: 'ЛЁГКАЯ',
    stars: 1,
    subtitle: 'Для разминки',
    reward: 5,
    avatar: '/assets/theme/monsters/task-easy.png?v=3',
    rewardImg: '/assets/theme/monsters/brain-icon.png',
  },
  {
    id: 'medium',
    label: 'СРЕДНЯЯ',
    stars: 2,
    subtitle: 'Надо подумать',
    reward: 10,
    recommended: true,
    avatar: '/assets/theme/monsters/task-medium.png?v=3',
    rewardImg: '/assets/theme/monsters/brain-medium.png',
  },
  {
    id: 'hard',
    label: 'СЛОЖНАЯ',
    stars: 3,
    subtitle: 'Реально сложно',
    reward: 20,
    avatar: '/assets/theme/monsters/task-hard.png?v=3',
    rewardImg: '/assets/theme/monsters/brain-chest.png',
  },
];

/** Задача кончается матом; иначе её цель — решающий перевес. */
export function isMatePuzzle(p: DailyPuzzle): boolean {
  const g = createGame(p.fen);
  for (const uci of p.solution) g.move(uci);
  return g.status().reason === 'checkmate';
}

/** Что найти. Число ходов не говорим нигде: это часть загадки. */
export function goalText(p: DailyPuzzle): string {
  const who = p.side === 'w' ? 'белых' : 'чёрных';
  return isMatePuzzle(p) ? `Поставьте мат за ${who}` : `Найдите сильнейшее продолжение за ${who}`;
}

/** Детерминированный выбор задачи дня по локальной дате YYYY-MM-DD и сложности. */
export function getDailyPuzzle(dateKey: string, difficulty: TaskDifficulty): DailyPuzzle {
  const pool = PUZZLES_DB.filter((p) => p.difficulty === difficulty);
  let hash = 0;
  const seed = `${dateKey}:${difficulty}`;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return pool[hash % pool.length]!;
}
