import { createGame } from '@chess/chess-core';
import type { Color, FEN, UCI } from '@chess/contract';

export type TaskDifficulty = 'easy' | 'medium' | 'hard';

export interface DailyPuzzle {
  id: string;
  difficulty: TaskDifficulty;
  title: string;
  fen: FEN;
  /** Последовательность UCI-ходов: [ход игрока, ответ соперника, ход игрока, ...]. Последний ход — мат или решающий перевес. */
  solution: readonly UCI[];
  /** Чей ход (сторона игрока). */
  side: Color;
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
    subtitle: 'Один точный ход',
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

/** Что найти: «Мат в 3 хода» или «Найди выигрыш». Число ходов до перевеса не говорим: это часть загадки. */
export function goalText(p: DailyPuzzle): string {
  if (!isMatePuzzle(p)) return 'Найди выигрыш';
  const n = (p.solution.length + 1) / 2;
  return `Мат в ${n} ${n === 1 ? 'ход' : n < 5 ? 'хода' : 'ходов'}`;
}

/**
 * Проверенная база задач (CHE-175): мат или решающий перевес.
 * Источники: классический сборник «Win at Chess», партии мастеров и позиции, найденные Stockfish в партиях движков.
 * Каждая прогнана через Stockfish 16 (от 1,5 млн узлов на ход, MultiPV): ход решения один выигрывает, остальные теряют перевес.
 * «Сложная» — та, где решение движок сам видит не сразу или расчёт длинный. Новую задачу проверяй так же:
 * юнит-тест видит легальность, форсированный мат и выигрыш материала, но не единственность решения.
 */
export const PUZZLES_DB: readonly DailyPuzzle[] = [
  // ════════ ЛЁГКАЯ: ОДИН ХОД — МАТ ИЛИ ВЫИГРЫШ ФИГУРЫ ════════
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
  {
    id: 'easy-01',
    difficulty: 'easy',
    title: 'Ладья рядом с королём',
    fen: 'r1br2k1/1p3pb1/nqpQ1np1/p6p/N3PP2/6PP/PPP1NRB1/R1B3K1 b - - 2 16',
    solution: ['b6f2'],
    side: 'b',
  },
  {
    id: 'easy-02',
    difficulty: 'easy',
    title: 'Конь без защиты',
    fen: 'r3k2r/pp1nnppp/4b3/3pb1q1/8/BPN1NBP1/P2PP2P/R2Q1RK1 b kq - 2 15',
    solution: ['e5c3'],
    side: 'b',
  },
  {
    id: 'easy-03',
    difficulty: 'easy',
    title: 'Забери коня',
    fen: '2kr3r/1pp2Nbp/p1q3pn/5p2/1P6/P1NB4/2PQ1PPP/R3R1K1 b - - 0 19',
    solution: ['h6f7'],
    side: 'b',
  },
  {
    id: 'easy-04',
    difficulty: 'easy',
    title: 'Размен в свою пользу',
    fen: '6r1/5pbk/3pbqp1/BQrNp2p/P2pP1nP/3P2P1/5PK1/3B1R1R b - - 2 29',
    solution: ['e6d5'],
    side: 'b',
  },
  {
    id: 'easy-05',
    difficulty: 'easy',
    title: 'Кто не защищён?',
    fen: '2rr2k1/4np2/p4bpp/1pNqp3/1P6/P1B1PQ1P/5PP1/2R2B1K w - - 2 31',
    solution: ['f3f6'],
    side: 'w',
  },
  {
    id: 'easy-06',
    difficulty: 'easy',
    title: 'Удар по линии h',
    fen: '2br2k1/2q3rn/p2NppQ1/2p1P3/Pp5R/4P3/1P3PPP/3R2K1 w - - 0 1',
    solution: ['h4h7'],
    side: 'w',
  },
  {
    id: 'easy-07',
    difficulty: 'easy',
    title: 'Беззащитный слон',
    fen: 'r1r3k1/5p1p/pbn1bqp1/1Q1p4/8/1NPB1N1P/PP3PP1/R2R2K1 w - - 0 18',
    solution: ['b5b6'],
    side: 'w',
  },
  {
    id: 'easy-08',
    difficulty: 'easy',
    title: 'Ход с темпом',
    fen: '1nr1k2r/1p2np1p/q3p1p1/3pP3/p1NP1b2/5N1P/PP3PP1/R1BQR1K1 w k - 11 21',
    solution: ['c4d6'],
    side: 'w',
    note: 'Конь ушёл из-под боя с шахом, и белые успевают забрать слона f4.',
  },
  {
    id: 'easy-09',
    difficulty: 'easy',
    title: 'Мат ферзём и ладьёй',
    fen: '6Q1/3kp1b1/p2q1rp1/1p5p/3n4/P6P/1P2R1P1/2R3K1 w - - 3 36',
    solution: ['g8c8'],
    side: 'w',
  },
  {
    id: 'easy-10',
    difficulty: 'easy',
    title: 'Мат под прикрытием слона',
    fen: 'r1b1kb1r/1p3pp1/2p5/p3nqBp/8/P1P2NP1/4PP1P/1R1QKB1R w Kkq - 0 16',
    solution: ['d1d8'],
    side: 'w',
  },

  // ════════ СРЕДНЯЯ: ДВА-ТРИ ХОДА, НАДО ПОДУМАТЬ ════════
  {
    id: 'mid-01',
    difficulty: 'medium',
    title: 'Шах с выигрышем ферзя',
    fen: '3R1rk1/8/5Qpp/2p5/2P1p1q1/P3P3/1P2PK2/8 b - - 0 1',
    solution: ['g4h4', 'f2g2', 'h4f6'],
    side: 'b',
  },
  {
    id: 'mid-02',
    difficulty: 'medium',
    title: 'Конь вклинивается',
    fen: '3r1rk1/p4ppp/1p2p3/q2n4/NnpP1P2/PP4P1/1Q3PBP/2RR2K1 b - - 0 20',
    solution: ['b4d3', 'd1d3', 'c4d3'],
    side: 'b',
  },
  {
    id: 'mid-03',
    difficulty: 'medium',
    title: 'Шах и вскрытие',
    fen: 'r2r4/1pp1bp1k/pN3n1p/P4Np1/8/1bP2PP1/1P2P2P/R1B2RK1 b - - 6 25',
    solution: ['e7c5', 'g1g2', 'c7b6'],
    side: 'b',
  },
  {
    id: 'mid-04',
    difficulty: 'medium',
    title: 'Сначала шах',
    fen: 'b4rk1/5pbp/1p2pnp1/QP1pn3/2pP1P2/2P1PN2/1BB3PP/5RK1 b - - 0 22',
    solution: ['e5f3', 'g2f3', 'b6a5'],
    side: 'b',
  },
  {
    id: 'mid-05',
    difficulty: 'medium',
    title: 'Королевская вилка',
    fen: '2k2r2/1pp3pp/p7/5b2/1nqPnN2/4BB2/1P3PPP/R2QK2R b - - 3 21',
    solution: ['b4c2', 'd1c2', 'c4c2'],
    side: 'b',
  },
  {
    id: 'mid-06',
    difficulty: 'medium',
    title: 'Размен и удар',
    fen: '3rr1k1/1q4bp/p3p1p1/Q1B1p3/2P1N3/6PP/1Pn2PK1/3RR3 b - - 2 25',
    solution: ['d8d1', 'e1d1', 'b7e4'],
    side: 'b',
  },
  {
    id: 'mid-07',
    difficulty: 'medium',
    title: 'Отвлечение ладьи',
    fen: '3r4/2p1rk2/1pQq1pp1/7p/1P1P4/P4P2/6PP/R1R3K1 b - - 0 1',
    solution: ['e7e1', 'c1e1', 'd6c6'],
    side: 'b',
  },
  {
    id: 'mid-08',
    difficulty: 'medium',
    title: 'Снять защитника',
    fen: '5rk1/p2rqppp/bp2pn2/4B3/2p5/PP2P1P1/3Q1PBP/R2R2K1 w - - 2 19',
    solution: ['e5f6', 'e7f6', 'd2d7'],
    side: 'w',
  },
  {
    id: 'mid-09',
    difficulty: 'medium',
    title: 'Вскрытая линия',
    fen: '7k/1b1r2p1/p6p/1p2qN2/3bP3/3Q4/P5PP/1B1R3K b - - 0 1',
    solution: ['d4g1', 'd1g1', 'd7d3'],
    side: 'b',
  },
  {
    id: 'mid-10',
    difficulty: 'medium',
    title: 'Ферзь на связке',
    fen: 'r1bq1bk1/pp4p1/7p/4Q3/8/1N5P/PP3PPK/R1B5 b - - 0 21',
    solution: ['f8d6', 'c1f4', 'd6e5'],
    side: 'b',
  },
  {
    id: 'mid-11',
    difficulty: 'medium',
    title: 'Конь открывает ладью',
    fen: '4Rbk1/5pp1/8/p4B2/P3NPP1/4q2P/6K1/2n5 w - - 2 50',
    solution: ['e4f6', 'g7f6', 'e8e3'],
    side: 'w',
  },
  {
    id: 'mid-12',
    difficulty: 'medium',
    title: 'Защитись и напади',
    fen: '4k3/1p3p1p/p3pqr1/7Q/4P3/1P6/PpP2P1P/3R1K2 w - - 2 24',
    solution: ['h5c5', 'f6d8', 'd1d8'],
    side: 'w',
  },
  {
    id: 'mid-13',
    difficulty: 'medium',
    title: 'Слон завлекает короля',
    fen: 'r1bq2k1/1pp2ppp/5n2/4r3/2p5/pP1BP3/P2QNPPP/R4RK1 w - - 0 16',
    solution: ['d3h7', 'g8h7', 'd2d8'],
    side: 'w',
  },
  {
    id: 'mid-14',
    difficulty: 'medium',
    title: 'Шах по диагонали',
    fen: 'r1q1kbnr/p1B1pppp/bp1p4/2p5/2P5/2N1PQ2/PP3PPP/R3KB1R w KQkq - 0 9',
    solution: ['f3c6', 'c8d7', 'c6a8'],
    side: 'w',
  },
  {
    id: 'mid-15',
    difficulty: 'medium',
    title: 'Конь прыгает с шахом',
    fen: '2kr3r/1pp2pp1/1bn5/p1q1pP1p/4P2P/P1PP2P1/1PK1Q1B1/R1B4R b - - 0 18',
    solution: ['c6d4', 'c2b1', 'd4e2'],
    side: 'b',
  },
  {
    id: 'mid-16',
    difficulty: 'medium',
    title: 'Жертва ферзя на f8',
    fen: '7k/pp4np/2p3p1/3pN1q1/3P4/Q7/1r3rPP/2R2RK1 w - - 0 1',
    solution: ['a3f8', 'f2f8', 'f1f8'],
    side: 'w',
  },
  {
    id: 'mid-17',
    difficulty: 'medium',
    title: 'Линия g и диагональ',
    fen: '2r1nr1k/pp1q1p1p/3bpp2/5P2/1P1Q4/P3P3/1B3P1P/R3K1R1 w Q - 0 1',
    solution: ['d4f6', 'e8f6', 'b2f6'],
    side: 'w',
  },
  {
    id: 'mid-18',
    difficulty: 'medium',
    title: 'Пешка ставит мат',
    fen: '5k2/6pp/p1qN4/1p1p4/3P4/2PKP2Q/PP3r2/3R4 b - - 0 1',
    solution: ['c6c4', 'd6c4', 'b5c4'],
    side: 'b',
  },
  {
    id: 'mid-19',
    difficulty: 'medium',
    title: 'Хладнокровное взятие',
    fen: 'r3r1k1/pp3p2/3p1npQ/1P1P3p/P2Pp1b1/6R1/3NBP1q/2K3R1 w - - 0 23',
    solution: ['e2g4', 'h2g1', 'g3g1'],
    side: 'w',
  },
  {
    id: 'mid-20',
    difficulty: 'medium',
    title: 'Отвлечение на восьмой',
    fen: '3r1r1k/1p4pp/p4p2/8/1PQR4/6Pq/P3PP2/2R3K1 b - - 0 1',
    solution: ['d8c8', 'c4c8', 'f8c8'],
    side: 'b',
  },
  {
    id: 'mid-21',
    difficulty: 'medium',
    title: 'Пешка решает',
    fen: '3q2k1/pp1r2b1/2p1r1p1/2P1ppnp/8/3PP1Q1/P4PPP/B1R1RBK1 b - - 0 28',
    solution: ['h5h4', 'g3g5', 'd8g5'],
    side: 'b',
  },
  {
    id: 'mid-22',
    difficulty: 'medium',
    title: 'Тихий ход ферзём',
    fen: 'r6k/4b3/4Qp2/1ppPqB2/4p3/7P/1P6/6RK w - - 2 32',
    solution: ['e6f7', 'e5h2', 'h1h2'],
    side: 'w',
  },
  {
    id: 'mid-23',
    difficulty: 'medium',
    title: 'Слон бьёт дважды',
    fen: '2r1n1k1/2q1bpp1/4b2p/Np1pp3/1PN5/2B1PB1P/1Q3PP1/R5K1 w - - 0 37',
    solution: ['c3e5', 'b5c4', 'e5c7'],
    side: 'w',
  },
  {
    id: 'm3-01',
    difficulty: 'medium',
    title: 'Спёртый мат Филидора',
    fen: '5rk1/pp3Npp/8/8/8/8/Q4PPP/6K1 w - - 0 1',
    solution: ['f7h6', 'g8h8', 'a2g8', 'f8g8', 'h6f7'],
    side: 'w',
  },
  {
    id: 'm3-02',
    difficulty: 'medium',
    title: 'Спёртый мат Филидора (чёрные)',
    fen: '6k1/q4ppp/8/8/8/8/PP3nPP/5RK1 b - - 0 1',
    solution: ['f2h3', 'g1h1', 'a7g1', 'f1g1', 'h3f2'],
    side: 'b',
  },
  {
    id: 'm3-03',
    difficulty: 'medium',
    title: 'Тройная жертва на 8-й',
    fen: '1rr3k1/5ppp/8/8/8/3R4/3R1PPP/3Q2K1 w - - 0 1',
    solution: ['d3d8', 'c8d8', 'd2d8', 'b8d8', 'd1d8'],
    side: 'w',
  },
  {
    id: 'm3-04',
    difficulty: 'medium',
    title: 'Мат Анастасии (жертва ферзя)',
    fen: '5rk1/1p3ppp/p7/3N4/8/4R2Q/PPP2PPP/6K1 w - - 0 1',
    solution: ['d5e7', 'g8h8', 'h3h7', 'h8h7', 'e3h3'],
    side: 'w',
  },
  {
    id: 'm3-05',
    difficulty: 'medium',
    title: 'Мат Анастасии (чёрные)',
    fen: '6k1/ppp2ppp/4r2q/8/3n4/P7/1P3PPP/5RK1 b - - 0 1',
    solution: ['d4e2', 'g1h1', 'h6h2', 'h1h2', 'e6h6'],
    side: 'b',
  },
  {
    id: 'm3-06',
    difficulty: 'medium',
    title: 'Мат Дамиано (жертва ладьи)',
    fen: '3q1rk1/4bpp1/3p2P1/8/8/8/4QPP1/6KR w - - 0 1',
    solution: ['h1h8', 'g8h8', 'e2h5', 'h8g8', 'h5h7'],
    side: 'w',
  },
  {
    id: 'm3-07',
    difficulty: 'medium',
    title: 'Двойной шах Рети (чёрные)',
    fen: '2kr1bnr/pppb1ppp/3q4/4N3/4Q3/2P5/PP3PPP/RNB1KB1R b KQ - 0 1',
    solution: ['d6d1', 'e1d1', 'd7g4', 'd1c2', 'g4d1'],
    side: 'b',
  },
  {
    id: 'm3-08',
    difficulty: 'medium',
    title: 'Жертва ферзя и мат по 5-й',
    fen: '5rk1/1p3ppp/p7/3NR3/8/7Q/PPP2PPP/6K1 w - - 0 1',
    solution: ['d5e7', 'g8h8', 'h3h7', 'h8h7', 'e5h5'],
    side: 'w',
  },
  {
    id: 'm3-09',
    difficulty: 'medium',
    title: 'Контрудар по первой (чёрные)',
    fen: '3q2k1/3r1ppp/3r4/8/8/8/5PPP/1RR3K1 b - - 0 1',
    solution: ['d6d1', 'c1d1', 'd7d1', 'b1d1', 'd8d1'],
    side: 'b',
  },
  {
    id: 'm3-10',
    difficulty: 'medium',
    title: 'Двойной шах Рети',
    fen: 'rnb1kb1r/pp3ppp/2p5/4q3/4n3/3Q4/PPPB1PPP/2KR1BNR w kq - 0 1',
    solution: ['d3d8', 'e8d8', 'd2g5', 'd8c7', 'g5d8'],
    side: 'w',
  },

  // ════════ СЛОЖНАЯ: ЖЕРТВЫ, ТИХИЕ ХОДЫ, ДЛИННЫЙ РАСЧЁТ ════════
  {
    id: 'hard-01',
    difficulty: 'hard',
    title: 'Ферзь за линию g',
    fen: '4k1r1/2p3r1/1pR1p3/3pP2p/3P2qP/P4N2/1PQ4P/5R1K b - - 0 1',
    solution: ['g4f3', 'f1f3', 'g7g1'],
    side: 'b',
  },
  {
    id: 'hard-02',
    difficulty: 'hard',
    title: 'Ладья без остановки',
    fen: 'k4r2/1R4pb/1pQp1n1p/3P4/5p1P/3P2P1/r1q1R2K/8 w - - 0 1',
    solution: ['b7b6', 'c2c6', 'e2a2', 'c6a4', 'a2a4'],
    side: 'w',
  },
  {
    id: 'hard-03',
    difficulty: 'hard',
    title: 'Жертва и охота на короля',
    fen: 'r3r2k/2R3pp/pp1q1p2/8/3P3R/7P/PP3PP1/3Q2K1 w - - 0 1',
    solution: ['h4h7', 'h8h7', 'd1h5', 'h7g8', 'h5f7', 'g8h8', 'f7g7'],
    side: 'w',
  },
  {
    id: 'hard-04',
    difficulty: 'hard',
    title: 'Тихий ферзь на h6',
    fen: '5r1k/1p1b1p1p/p2ppb2/5P1B/1q6/1Pr3R1/2PQ2PP/5R1K w - - 0 1',
    solution: ['d2h6', 'c3g3', 'h5g6', 'g3g6', 'f5g6', 'a6a5', 'h6f8'],
    side: 'w',
  },
  {
    id: 'hard-05',
    difficulty: 'hard',
    title: 'Охота на короля',
    fen: 'r1b1kb1r/pppp1ppp/5q2/4n3/3KP3/2N3PN/PPP4P/R1BQ1B1R b kq - 0 1',
    solution: ['f8c5', 'd4c5', 'f6b6', 'c5d5', 'b6d6'],
    side: 'b',
  },
  {
    id: 'hard-06',
    difficulty: 'hard',
    title: 'Каскад ударов',
    fen: 'r4rk1/1b3Npp/p7/1p3Q2/3P4/1B2q3/P5PP/3n1R1K b - - 0 1',
    solution: ['b7g2', 'h1g2', 'e3b3', 'a2b3', 'd1e3', 'g2g1', 'e3f5'],
    side: 'b',
    note: 'Конь f7 теряется, у чёрных остаётся лишняя ладья.',
  },
  {
    id: 'hard-07',
    difficulty: 'hard',
    title: 'Лавина на первой',
    fen: '2r2bk1/pp3ppp/2r5/1q2P3/3P1P2/PP1R2PP/1B5K/2RQ4 b - - 2 27',
    solution: ['c6c1', 'b2c1', 'c8c1'],
    side: 'b',
  },
  {
    id: 'hard-08',
    difficulty: 'hard',
    title: 'Размен с подвохом',
    fen: '4r1k1/pp2qp1p/6p1/2P2p2/QP6/P1b1rN1P/6P1/2R1R2K w - - 1 26',
    solution: ['e1e3', 'e7e3', 'c1c3'],
    side: 'w',
  },
  {
    id: 'hard-09',
    difficulty: 'hard',
    title: 'Конь гонит ладью',
    fen: 'r4k2/pp1b1p1p/6p1/2np4/3N4/2P3P1/PP1rBP1P/1R2R1K1 w - - 6 21',
    solution: ['d4f3', 'd2e2', 'e1e2'],
    side: 'w',
  },
  {
    id: 'hard-10',
    difficulty: 'hard',
    title: 'Центральный прорыв',
    fen: '2br2k1/2p2pnp/ppNq1bp1/8/3PrP2/PQN3P1/1P5P/3RR1K1 w - - 0 23',
    solution: ['c3e4', 'd6c6', 'd4d5', 'c6d6', 'e4d6'],
    side: 'w',
  },
  {
    id: 'hard-11',
    difficulty: 'hard',
    title: 'Длинный расчёт',
    fen: 'r2qr3/2pp1pkp/b1p3p1/p7/P7/1PnBPQ2/2PN1PPP/R4RK1 w - - 4 15',
    solution: ['d3a6', 'a8a6', 'e3e4', 'd8f6', 'f3d3', 'c6c5', 'e4e5', 'c3e2', 'd3e2'],
    side: 'w',
  },
  {
    id: 'hard-12',
    difficulty: 'hard',
    title: 'Перегруженный слон',
    fen: '5rk1/5ppp/b1p1p3/2PnP3/1q1B4/6P1/4rP1P/1BQRR1K1 w - - 9 29',
    solution: ['e1e2', 'a6e2', 'c1c2', 'f8b8', 'c2e2'],
    side: 'w',
  },
  {
    id: 'hard-13',
    difficulty: 'hard',
    title: 'Ферзь ломает защиту',
    fen: '3rr1k1/2p2pbp/bpnq2p1/p2np1N1/P7/2PP1QP1/1P3PBP/R1B1R1K1 w - - 0 16',
    solution: ['f3f7', 'g8h8', 'f7e8', 'd8e8', 'g5f7', 'h8g8', 'f7d6'],
    side: 'w',
  },
  {
    id: 'hard-14',
    difficulty: 'hard',
    title: 'Ловушка в дебюте',
    fen: 'rnbqkb1r/pppp1ppp/8/4P3/6n1/7P/PPPNPPP1/R1BQKBNR b KQkq - 0 1',
    solution: ['g4e3'],
    side: 'b',
    note: 'Ферзь d1 пойман, а брать коня нельзя: ферзь ставит мат с h4.',
  },
  {
    id: 'hard-15',
    difficulty: 'hard',
    title: 'Ферзь зашёл слишком далеко',
    fen: 'r1br2k1/pp2bppp/2nppn2/8/2P1PB2/2N2P2/PqN1B1PP/R2Q1R1K w - - 0 1',
    solution: ['c3a4'],
    side: 'w',
    note: 'Ферзь b2 пойман: взять ладью a1 — потерять его.',
  },
  {
    id: 'hard-16',
    difficulty: 'hard',
    title: 'Нет дороги назад',
    fen: 'r1b1r1k1/pp1n1pbp/1qp3p1/3p4/1B1P4/Q3PN2/PP2BPPP/R4RK1 w - - 0 1',
    solution: ['b4a5'],
    side: 'w',
    note: 'Ферзю b6 некуда уйти.',
  },
  {
    id: 'hard-17',
    difficulty: 'hard',
    title: 'Связка по центру',
    fen: '3r2k1/1p1b1pp1/pq5p/8/3NR3/2PQ3P/PP3PP1/6K1 b - - 0 1',
    solution: ['d7f5'],
    side: 'b',
    note: 'Слон бьёт ладью e4, а за ней на той же диагонали ферзь.',
  },
  {
    id: 'hard-18',
    difficulty: 'hard',
    title: 'Ферзь уходит с выгодой',
    fen: '4r1k1/p1qr1p2/2pb1Bp1/1p5p/3P1n1R/1B3P2/PP3PK1/2Q4R w - - 0 1',
    solution: ['c1f4'],
    side: 'w',
    note: 'Коня забрали бесплатно: если слон берёт ферзя, ладьи ставят мат по линии h.',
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
