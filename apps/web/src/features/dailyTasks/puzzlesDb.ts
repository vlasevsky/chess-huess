import type { Color, FEN, UCI } from '@chess/contract';

export type TaskDifficulty = 'easy' | 'medium' | 'hard';

export interface DailyPuzzle {
  id: string;
  difficulty: TaskDifficulty;
  title: string;
  fen: FEN;
  /** Последовательность UCI-ходов: [ход игрока, ответ соперника, ход игрока, ...]. Последний ход — мат! */
  solution: readonly UCI[];
  /** Чей ход (сторона игрока). */
  side: Color;
}

export interface TaskDifficultyMeta {
  id: TaskDifficulty;
  label: string;
  stars: number;
  subtitle: string;
  reward: number;
  mateIn: 1 | 2 | 3;
  recommended?: boolean;
  avatar: string;
  rewardImg: string;
}

export const TASK_DIFFICULTIES: readonly TaskDifficultyMeta[] = [
  {
    id: 'easy',
    label: 'ЛЁГКАЯ',
    stars: 1,
    subtitle: 'Мат в 1 ход',
    reward: 15,
    mateIn: 1,
    avatar: '/assets/theme/monsters/task-easy.png',
    rewardImg: '/assets/theme/monsters/brain-icon.png',
  },
  {
    id: 'medium',
    label: 'СРЕДНЯЯ',
    stars: 2,
    subtitle: 'Мат в 2 хода',
    reward: 50,
    mateIn: 2,
    recommended: true,
    avatar: '/assets/theme/monsters/task-medium.png?v=2',
    rewardImg: '/assets/theme/monsters/brain-medium.png',
  },
  {
    id: 'hard',
    label: 'СЛОЖНАЯ',
    stars: 3,
    subtitle: 'Мат в 3 хода — сложный этюд',
    reward: 150,
    mateIn: 3,
    avatar: '/assets/theme/monsters/task-hard.png',
    rewardImg: '/assets/theme/monsters/brain-mega.png',
  },
];

/**
 * Проверенная база тактических задач на мат в 1, 2 и 3 хода (30 задач: 10 + 10 + 10).
 * Юнит-тест проверяет через @chess/chess-core, что позиция возможна, а мат форсирован при любой защите соперника.
 * Единственность решения он не проверяет: новую задачу прогоняй через Stockfish (MultiPV по всем ходам), иначе экран отвергнет верный ход.
 */
export const PUZZLES_DB: readonly DailyPuzzle[] = [
  // ════════ ЛЁГКАЯ: МАТ В 1 ХОД (10 задач) ════════
  {
    id: 'm1-01',
    difficulty: 'easy',
    title: 'Последняя горизонталь',
    fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
    solution: ['d1d8'],
    side: 'w',
  },
  {
    id: 'm1-02',
    difficulty: 'easy',
    title: 'Детский удар',
    fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    solution: ['h5f7'],
    side: 'w',
  },
  {
    id: 'm1-03',
    difficulty: 'easy',
    title: 'Спёртый конь',
    fen: '6rk/6pp/7N/8/8/8/6PP/6K1 w - - 0 1',
    solution: ['h6f7'],
    side: 'w',
  },
  {
    id: 'm1-04',
    difficulty: 'easy',
    title: 'Поцелуй ферзя',
    fen: '6k1/5ppp/6b1/8/8/5Q2/5PPP/6K1 w - - 0 1',
    solution: ['f3a8'],
    side: 'w',
  },
  {
    id: 'm1-05',
    difficulty: 'easy',
    title: 'Арабский мат',
    fen: '7k/R7/5N2/8/8/8/8/6K1 w - - 0 1',
    solution: ['a7h7'],
    side: 'w',
  },
  {
    id: 'm1-06',
    difficulty: 'easy',
    title: 'Дурацкий мат',
    fen: 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2',
    solution: ['d8h4'],
    side: 'b',
  },
  {
    id: 'm1-07',
    difficulty: 'easy',
    title: 'Смертельный ферзь',
    fen: '5rk1/5p1p/5BpQ/8/8/8/5PPP/6K1 w - - 0 1',
    solution: ['h6g7'],
    side: 'w',
  },
  {
    id: 'm1-08',
    difficulty: 'easy',
    title: 'Мат на первой (чёрные)',
    fen: '6k1/5ppp/8/8/8/3r4/5PPP/6K1 b - - 0 1',
    solution: ['d3d1'],
    side: 'b',
  },
  {
    id: 'm1-09',
    difficulty: 'easy',
    title: 'Линейный мат в углу',
    fen: 'k7/1R6/1K6/7p/8/8/8/7R w - - 0 1',
    solution: ['h1a1'],
    side: 'w',
  },
  {
    id: 'm1-10',
    difficulty: 'easy',
    title: 'Ферзь под защитой коня',
    fen: 'r4r1k/ppp2ppp/8/6N1/8/7Q/PPP2PPP/5RK1 w - - 0 1',
    solution: ['h3h7'],
    side: 'w',
  },

  // ════════ СРЕДНЯЯ: МАТ В 2 ХОДА (10 задач) ════════
  {
    id: 'm2-01',
    difficulty: 'medium',
    title: 'Опера Морфи',
    fen: '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 16',
    solution: ['b3b8', 'd7b8', 'd1d8'],
    side: 'w',
  },
  {
    id: 'm2-02',
    difficulty: 'medium',
    title: 'Спёртый мат за 2 хода',
    fen: '5r1k/6pp/7N/8/8/1Q6/6PP/6K1 w - - 0 1',
    solution: ['b3g8', 'f8g8', 'h6f7'],
    side: 'w',
  },
  {
    id: 'm2-03',
    difficulty: 'medium',
    title: 'Перегрузка на 8-й',
    fen: '2r3k1/5ppp/8/8/8/8/3Q1PPP/3R2K1 w - - 0 1',
    solution: ['d2d8', 'c8d8', 'd1d8'],
    side: 'w',
  },
  {
    id: 'm2-04',
    difficulty: 'medium',
    title: 'Мат Бодена',
    fen: '2kr3r/pp1n1ppp/2p2n2/8/5B2/5Q2/PPP1BPPP/R5K1 w - - 0 1',
    solution: ['f3c6', 'b7c6', 'e2a6'],
    side: 'w',
  },
  {
    id: 'm2-05',
    difficulty: 'medium',
    title: 'Две ладьи на 8-й',
    fen: '3r2k1/5ppp/8/8/8/8/4RPPP/4R1K1 w - - 0 1',
    solution: ['e2e8', 'd8e8', 'e1e8'],
    side: 'w',
  },
  {
    id: 'm2-06',
    difficulty: 'medium',
    title: 'Жертва ферзя на f7',
    fen: '5rk1/5ppp/8/8/2B5/5Q2/5PPP/4R1K1 w - - 0 1',
    solution: ['f3f7', 'f8f7', 'e1e8'],
    side: 'w',
  },
  {
    id: 'm2-07',
    difficulty: 'medium',
    title: 'Спёртый мат за 2 (чёрные)',
    fen: '6k1/5ppp/1q6/8/8/7n/6PP/5R1K b - - 0 1',
    solution: ['b6g1', 'f1g1', 'h3f2'],
    side: 'b',
  },
  {
    id: 'm2-08',
    difficulty: 'medium',
    title: 'Перегрузка на 1-й (чёрные)',
    fen: '3r2k1/3q1ppp/8/8/8/8/5PPP/2R3K1 b - - 0 1',
    solution: ['d7d1', 'c1d1', 'd8d1'],
    side: 'b',
  },
  {
    id: 'm2-09',
    difficulty: 'medium',
    title: 'Жертва ферзя на h7 (Анастасия)',
    fen: '5r1k/4Nppp/p7/8/8/4R2Q/5PPP/6K1 w - - 0 1',
    solution: ['h3h7', 'h8h7', 'e3h3'],
    side: 'w',
  },
  {
    id: 'm2-10',
    difficulty: 'medium',
    title: 'Жертва ферзя на f2 (чёрные)',
    fen: '4r1k1/5ppp/5q2/2b5/8/8/5PPP/5RK1 b - - 0 1',
    solution: ['f6f2', 'f1f2', 'e8e1'],
    side: 'b',
  },

  // ════════ СЛОЖНАЯ: МАТ В 3 ХОДА — СЛОЖНЫЕ КОМБИНАЦИИ (10 задач) ════════
  {
    id: 'm3-01',
    difficulty: 'hard',
    title: 'Спёртый мат Филидора',
    fen: '5rk1/pp3Npp/8/8/8/8/Q4PPP/6K1 w - - 0 1',
    solution: ['f7h6', 'g8h8', 'a2g8', 'f8g8', 'h6f7'],
    side: 'w',
  },
  {
    id: 'm3-02',
    difficulty: 'hard',
    title: 'Спёртый мат Филидора (чёрные)',
    fen: '6k1/q4ppp/8/8/8/8/PP3nPP/5RK1 b - - 0 1',
    solution: ['f2h3', 'g1h1', 'a7g1', 'f1g1', 'h3f2'],
    side: 'b',
  },
  {
    id: 'm3-03',
    difficulty: 'hard',
    title: 'Тройная жертва на 8-й',
    fen: '1rr3k1/5ppp/8/8/8/3R4/3R1PPP/3Q2K1 w - - 0 1',
    solution: ['d3d8', 'c8d8', 'd2d8', 'b8d8', 'd1d8'],
    side: 'w',
  },
  {
    id: 'm3-04',
    difficulty: 'hard',
    title: 'Мат Анастасии (жертва ферзя)',
    fen: '5rk1/1p3ppp/p7/3N4/8/4R2Q/PPP2PPP/6K1 w - - 0 1',
    solution: ['d5e7', 'g8h8', 'h3h7', 'h8h7', 'e3h3'],
    side: 'w',
  },
  {
    id: 'm3-05',
    difficulty: 'hard',
    title: 'Мат Анастасии (чёрные)',
    fen: '6k1/ppp2ppp/4r2q/8/3n4/P7/1P3PPP/5RK1 b - - 0 1',
    solution: ['d4e2', 'g1h1', 'h6h2', 'h1h2', 'e6h6'],
    side: 'b',
  },
  {
    id: 'm3-06',
    difficulty: 'hard',
    title: 'Мат Дамиано (жертва ладьи)',
    fen: '3q1rk1/4bpp1/3p2P1/8/8/8/4QPP1/6KR w - - 0 1',
    solution: ['h1h8', 'g8h8', 'e2h5', 'h8g8', 'h5h7'],
    side: 'w',
  },
  {
    id: 'm3-07',
    difficulty: 'hard',
    title: 'Двойной шах Рети (чёрные)',
    fen: '2kr1bnr/pppb1ppp/3q4/4N3/4Q3/2P5/PP3PPP/RNB1KB1R b KQ - 0 1',
    solution: ['d6d1', 'e1d1', 'd7g4', 'd1c2', 'g4d1'],
    side: 'b',
  },
  {
    id: 'm3-08',
    difficulty: 'hard',
    title: 'Жертва ферзя и мат по 5-й',
    fen: '5rk1/1p3ppp/p7/3NR3/8/7Q/PPP2PPP/6K1 w - - 0 1',
    solution: ['d5e7', 'g8h8', 'h3h7', 'h8h7', 'e5h5'],
    side: 'w',
  },
  {
    id: 'm3-09',
    difficulty: 'hard',
    title: 'Контрудар по первой (чёрные)',
    fen: '3q2k1/3r1ppp/3r4/8/8/8/5PPP/1RR3K1 b - - 0 1',
    solution: ['d6d1', 'c1d1', 'd7d1', 'b1d1', 'd8d1'],
    side: 'b',
  },
  {
    id: 'm3-10',
    difficulty: 'hard',
    title: 'Двойной шах Рети',
    fen: 'rnb1kb1r/pp3ppp/2p5/4q3/4n3/3Q4/PPPB1PPP/2KR1BNR w kq - 0 1',
    solution: ['d3d8', 'e8d8', 'd2g5', 'd8c7', 'g5d8'],
    side: 'w',
  },
];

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
