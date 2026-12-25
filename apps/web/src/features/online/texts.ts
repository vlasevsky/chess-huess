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
  return { title: winner === me ? 'Вы победили' : 'Вы проиграли', detail: reason };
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

/** Момент старта — одними словами у автора ссылки и у приглашённого (CHE-260, контракт §3 «Вход»). */
export const START_NOTE = 'После принятия партия начнётся сразу. Белые ходят первыми.';

/** Ссылка уже не сработает, повторять нечего. Остальное — сбой связи или сервера, помогает «Повторить». */
export const FINAL_ERRORS = ['not_found', 'foreign_game', 'already_full', 'aborted', 'session_expired'];

export const ERRORS: Record<string, string> = {
  not_found: 'Приглашение не найдено. Возможно, его отменили.',
  foreign_game: 'Это чужая партия. Попросите у игрока ссылку-приглашение.',
  already_full: 'К этой партии уже подключились.',
  // Сервер отдаёт один статус и для отмены, и для истёкшего срока (контракт §3, «Срок приглашения»).
  aborted: 'Прошло 24 часа или друг его отменил. Попросите новую ссылку.',
  session_expired: 'Сессия закончилась. Войдите в аккаунт снова, и партия откроется.',
  network: 'Сервер не ответил. Проверьте интернет и нажмите «Повторить».',
  join_network: 'Сервер не ответил. Проверьте интернет и нажмите «Принять вызов» ещё раз.',
};

export const colorName = (c: Color, form: 'nom' | 'inst' = 'nom') =>
  form === 'inst' ? (c === 'w' ? 'белыми' : 'чёрными') : c === 'w' ? 'белые' : 'чёрные';
