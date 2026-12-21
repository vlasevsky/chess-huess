import { ApiRequestError, errorCode } from '@/features/online/api';

const TEXTS: Record<string, string> = {
  email_taken: 'На эту почту уже есть аккаунт.',
  username_taken: 'Это имя уже занято.',
  invalid_credentials: 'Неверная почта или пароль.',
  invalid_params: 'Проверьте, правильно ли заполнены поля.',
  invalid_google_token: 'Google не подтвердил вход. Попробуйте ещё раз.',
  google_unavailable: 'Вход через Google сейчас не работает. Войдите по почте.',
  google_taken: 'Этот Google уже привязан к другому игроку.',
  google_already_linked: 'К аккаунту уже привязан другой Google.',
  conflict: 'Имя или почту только что заняли. Попробуйте другие.',
  session_expired: 'Сессия закончилась. Войдите снова.',
  session_changed: 'В другой вкладке вошли под другим именем. Обновите страницу.',
  network: 'Сервер недоступен. Проверьте интернет и попробуйте ещё раз.',
};

const plural = new Intl.PluralRules('ru');
const MINUTES: Record<string, string> = { one: 'минуту', few: 'минуты' };

/** Ошибка входа, регистрации или аккаунта словами игрока. */
export function accountError(e: unknown): string {
  const code = errorCode(e);
  if (code === 'too_many_requests') {
    const min = Math.max(1, Math.ceil(((e as ApiRequestError).retryAfter ?? 60) / 60));
    return `Слишком много попыток. Попробуйте через ${min}\u00a0${MINUTES[plural.select(min)] ?? 'минут'}.`;
  }
  return TEXTS[code] ?? 'Что-то пошло не так. Попробуйте ещё раз.';
}
