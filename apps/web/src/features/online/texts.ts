import { INVITE_TTL_MS, type Color, type Game } from '@chess/contract';
import { capital, reviewHeadline } from '@/features/review/model';
import { fenTurn } from './clock';

/**
 * Итог онлайн-партии для карточки «Итог партии» (UX/UI §3.4): заголовок и причина
 * с точки зрения игрока (или зрителя, если me = null). Все тексты итога — только здесь.
 */
export function resultText(game: Game, me: Color | null): { title: string; detail: string } {
  if (game.status === 'aborted') {
    if (!game.white || !game.black) return ownInviteText(game);
    return { title: 'Партия отменена', detail: abortDetail(game, me) };
  }
  // Теми же словами, что разбор и карточка «Поделиться» (CHE-287): «Соперник сдался», «У вас вышло время».
  const reason = game.endReason === 'abandoned' ? 'Соперник ушёл' : capital(reviewHeadline(game.result, game.endReason, me).reason);
  if (game.result === '1/2-1/2') return { title: 'Ничья', detail: reason };
  const winner: Color | null = game.result === '1-0' ? 'w' : game.result === '0-1' ? 'b' : null;
  if (!winner) return { title: 'Партия идёт', detail: '' };
  if (!me) return { title: winner === 'w' ? 'Победили белые' : 'Победили чёрные', detail: reason };
  return { title: winner === me ? 'Вы победили' : 'Вы проиграли', detail: reason };
}

/** Своё приглашение никто не принял. Отменить можно только до срока, поэтому причину видно по времени (контракт §3, «Отмена»). */
function ownInviteText(game: Game): { title: string; detail: string } {
  return Date.parse(game.updatedAt) - Date.parse(game.createdAt) >= INVITE_TTL_MS
    ? { title: 'Приглашение устарело', detail: 'За 24\u00a0часа никто не принял вызов.' }
    : { title: 'Приглашение отменено', detail: 'По этой ссылке уже никто не войдёт.' };
}

/** Почему отменена (docs/design/first-move.md, «Партия отменена»): сторона, чей ход, не сделала первый ход за 30 с. */
function abortDetail(game: Game, me: Color | null): string {
  const late = fenTurn(game.currentFen);
  const who = !me ? (late === 'w' ? 'Белые не сделали' : 'Чёрные не сделали') : late === me ? 'Вы не сделали' : 'Соперник не сделал';
  return `${who} первый ход за 30\u00a0секунд`;
}

/** Момент старта — одними словами у автора ссылки и у приглашённого (CHE-260, контракт §3 «Вход»). */
export const START_NOTE = 'После принятия партия начнётся сразу. Белые ходят первыми.';

export interface LinkError {
  title: string;
  text: string;
  /** Повтор может помочь. Иначе предлагаем создать своё приглашение. */
  retry?: boolean;
}

const NOT_FOUND: LinkError = {
  title: 'Приглашение не найдено',
  text: 'Возможно, ссылка скопирована не целиком. Проверьте её или попросите новую.',
};

/** Почему ссылка не открылась: коды контракта и причины закрытого приглашения (docs/design/lobby.md, «Ссылка не сработала»). */
const ERRORS: Record<string, LinkError> = {
  expired: { title: 'Приглашение устарело', text: 'Ссылка действует 24\u00a0часа, и срок вышел. Попросите новую или пригласите друга сами.' },
  cancelled: { title: 'Приглашение отменено', text: 'Друг отменил вызов. Попросите новую ссылку или пригласите друга сами.' },
  // Прежний сервер причину не называет.
  aborted: { title: 'Приглашение больше не действует', text: 'Прошло 24\u00a0часа или друг его отменил. Попросите новую ссылку или пригласите друга сами.' },
  already_full: { title: 'Место уже занято', text: 'Вызов по этой ссылке уже приняли. Вы можете пригласить друга на новую партию.' },
  foreign_game: { title: 'Это чужая партия', text: 'Открыть её могут только сами игроки. Вы можете пригласить друга на новую партию.' },
  not_found: NOT_FOUND,
  // Адрес партии испорчен: сервер не узнал в нём номер.
  invalid_params: NOT_FOUND,
  session_expired: { title: 'Нужно войти', text: 'Сессия закончилась. Войдите в аккаунт снова, и партия откроется.' },
  network: { title: 'Нет связи с сервером', text: 'Партия и приглашение не пропали. Проверьте интернет и попробуйте ещё раз.', retry: true },
  too_many_requests: { title: 'Слишком много попыток', text: 'Подождите минуту и попробуйте ещё раз.', retry: true },
  session_changed: { title: 'Вы вошли под другим именем', text: 'Это случилось в соседней вкладке. Попробуйте открыть ссылку ещё раз.', retry: true },
};

const UNKNOWN: LinkError = { title: 'Не получилось открыть ссылку', text: 'Ошибка на нашей стороне. Попробуйте ещё раз чуть позже.', retry: true };

export const linkError = (code: string | null): LinkError => ERRORS[code ?? ''] ?? UNKNOWN;

export const colorName = (c: Color, form: 'nom' | 'inst' = 'nom') =>
  form === 'inst' ? (c === 'w' ? 'белыми' : 'чёрными') : c === 'w' ? 'белые' : 'чёрные';
