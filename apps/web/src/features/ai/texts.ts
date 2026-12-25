import type { Color, EndReason, GameResult } from '@chess/contract';

const REASON: Partial<Record<EndReason, string>> = {
  checkmate: 'Мат',
  stalemate: 'Пат',
  insufficient_material: 'Недостаточно материала',
  threefold: 'Троекратное повторение',
  fifty_moves: 'Правило 50 ходов',
  agreement: 'Ничья по согласию',
  timeout: 'Время вышло',
};

/** Итог партии против ИИ с точки зрения игрока (UX/UI §3.4): «Победа!», «Поражение», «Ничья» + причина. */
export function aiResultText(result: GameResult, reason: EndReason | null, me: Color): { title: string; detail: string } {
  if (result === '1/2-1/2') return { title: 'Ничья', detail: (reason && REASON[reason]) ?? '' };
  const winner: Color | null = result === '1-0' ? 'w' : result === '0-1' ? 'b' : null;
  if (!winner) return { title: 'Партия идёт', detail: '' };
  if (reason === 'resign') return winner === me ? { title: 'Победа!', detail: 'ИИ сдался' } : { title: 'Поражение', detail: 'Вы сдались' };
  if (reason === 'timeout') return winner === me ? { title: 'Победа!', detail: 'У ИИ вышло время' } : { title: 'Поражение', detail: 'У вас вышло время' };
  const detail = (reason && REASON[reason]) ?? '';
  return winner === me ? { title: 'Победа!', detail } : { title: 'Поражение', detail };
}

/** Характер уровней ИИ — строка под плитками сложности (docs/design/prototype/home.html). */
export const AI_LEVEL_NOTES: Readonly<Record<1 | 2 | 3 | 4 | 5, string>> = {
  1: 'Только учится и часто ошибается.',
  2: 'Знает основы, но зевает фигуры.',
  3: 'Играет крепко, ловит грубые ошибки.',
  4: 'Редко ошибается. Нужен план.',
  5: 'Самый сильный. Удачи.',
};
