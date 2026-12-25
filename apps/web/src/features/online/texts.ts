import type { Color, EndReason, Game } from '@chess/contract';
import { fenTurn } from './clock';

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
  if (game.status === 'aborted') return { title: 'Партия отменена', detail: abortDetail(game, me) };
  const reason = game.endReason ? REASONS[game.endReason] : '';
  if (game.result === '1/2-1/2') return { title: 'Ничья', detail: reason };
  const winner: Color | null = game.result === '1-0' ? 'w' : game.result === '0-1' ? 'b' : null;
  if (!winner) return { title: 'Партия идёт', detail: '' };
  if (!me) return { title: winner === 'w' ? 'Победили белые' : 'Победили чёрные', detail: reason };
  const won = winner === me;
  const title = won ? 'Вы победили' : 'Вы проиграли';
  if (game.endReason === 'resign') return { title, detail: won ? 'Соперник сдался' : 'Вы сдались' };
  if (game.endReason === 'timeout') return { title, detail: won ? 'У соперника вышло время' : 'У вас вышло время' };
  return { title, detail: reason };
}

/**
 * Почему отменена (docs/design/first-move.md, «Партия отменена»): оба цвета заняты — сторона,
 * чей ход, не сделала первый ход за 30 с; иначе отменено приглашение (создателем или по сроку 24 ч).
 */
function abortDetail(game: Game, me: Color | null): string {
  if (!game.white || !game.black) return 'Приглашение больше не действует.';
  const late = fenTurn(game.currentFen);
  const who = !me ? (late === 'w' ? 'Белые не сделали' : 'Чёрные не сделали') : late === me ? 'Вы не сделали' : 'Соперник не сделал';
  return `${who} первый ход за 30\u00a0секунд`;
}

export const ERRORS: Record<string, string> = {
  not_found: 'Приглашение не найдено. Возможно, его отменили.',
  foreign_game: 'Это чужая партия. Попросите у игрока ссылку-приглашение.',
  already_full: 'К этой партии уже подключились.',
  aborted: 'Приглашение отменено.',
  session_expired: 'Сессия закончилась. Войдите в аккаунт снова, и партия откроется.',
  network: 'Сервер недоступен. Проверьте соединение и обновите страницу.',
};

export const colorName = (c: Color, form: 'nom' | 'inst' = 'nom') =>
  form === 'inst' ? (c === 'w' ? 'белыми' : 'чёрными') : c === 'w' ? 'белые' : 'чёрные';
