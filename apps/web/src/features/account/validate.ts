/** Проверка полей входа и регистрации (контракт §3, «Валидация»). Ошибка — текст или null. */

export const USERNAME_MAX = 20;
const USERNAME = /^[A-Za-z0-9_]{3,20}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Предел bcrypt — в байтах UTF-8: кириллица занимает по два. */
const PASSWORD_MAX_BYTES = 72;

export function emailError(raw: string): string | null {
  const email = raw.trim();
  if (!email) return 'Введите почту';
  return EMAIL.test(email) && email.length <= 254 ? null : 'Проверьте адрес почты';
}

export function newPasswordError(password: string): string | null {
  if (password.trim() === '') return 'Придумайте пароль';
  if (password.length < 8) return 'Не короче 8 символов';
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) return 'Слишком длинный пароль';
  return null;
}

export function usernameError(raw: string): string | null {
  const name = raw.trim();
  if (!name) return 'Придумайте имя для друзей';
  return USERNAME.test(name) ? null : 'От 3 до 20 символов: латинские буквы, цифры и _';
}
