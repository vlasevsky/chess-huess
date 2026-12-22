import { accountError } from '@/features/account/errors';
import { errorCode } from '@/features/online/api';

const TEXTS: Record<string, string> = {
  not_found: 'Игрок не найден.',
  no_request: 'Этой заявки уже нет.',
  requests_closed: 'Игрок не принимает заявки в друзья.',
  friend_limit: 'Слишком много друзей или неотвеченных заявок.',
  not_friends: 'Вызвать можно только друга.',
  challenge_exists: 'Вызов между вами уже есть.',
  forbidden: 'Нужен аккаунт.',
};

/** Ошибка друзей и вызовов словами игрока. */
export const friendError = (e: unknown): string => TEXTS[errorCode(e)] ?? accountError(e);
/** То же для ответа на вызов: `not_found` там значит, что вызов уже закрыт. */
export const challengeError = (e: unknown): string =>
  errorCode(e) === 'not_found' ? 'Этот вызов уже не действует.' : friendError(e);
