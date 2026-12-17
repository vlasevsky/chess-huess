import type { Color, EndReason, Game } from '@chess/contract';

const REASONS: Record<EndReason, string> = {
  checkmate: 'Мат',
  resign: 'Сдача',
  timeout: 'Время вышло',
  stalemate: 'Пат',
  insufficient_material: 'Недостаточно материала',
  threefold: 'Троекратное повторение',
  fifty_moves: 'Правило 50 ходов',
  agreement: 'По согласию',
  abandoned: 'Соперник ушёл',
};

/**
 * Итог онлайн-партии для карточки «Итог партии» (UX/UI §3.4): заголовок и причина
 * с точки зрения игрока (или зрителя, если me = null). Все тексты итога — только здесь.
 */
export function resultText(game: Game, me: Color | null): { title: string; detail: string } {
  if (game.status === 'aborted') return { title: 'Партия отменена', detail: 'Приглашение больше не действует.' };
  const reason = game.endReason ? REASONS[game.endReason] : '';
  if (game.result === '1/2-1/2') return { title: 'Ничья', detail: reason };
  const winner: Color | null = game.result === '1-0' ? 'w' : game.result === '0-1' ? 'b' : null;
  if (!winner) return { title: 'Партия идёт', detail: '' };
  if (!me) return { title: winner === 'w' ? 'Победили белые' : 'Победили чёрные', detail: reason };
  return { title: winner === me ? 'Вы победили' : 'Вы проиграли', detail: reason };
}

export const ERRORS: Record<string, string> = {
  not_found: 'Приглашение не найдено. Возможно, его отменили.',
  already_full: 'К этой партии уже подключились.',
  aborted: 'Приглашение отменено.',
  network: 'Сервер недоступен. Проверьте соединение и обновите страницу.',
};

export const colorName = (c: Color, form: 'nom' | 'inst' = 'nom') =>
  form === 'inst' ? (c === 'w' ? 'белыми' : 'чёрными') : c === 'w' ? 'белые' : 'чёрные';
