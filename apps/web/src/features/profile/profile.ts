import { AVATAR_IDS, type AvatarId } from '@chess/contract';

/** Профиль гостя на клиенте (контракт §3, «Профиль гостя»). Источник истины — localStorage. */
export interface GuestProfile {
  displayName: string;
  avatar: AvatarId;
}

export const NAME_MAX = 16;
export const DEFAULT_AVATAR: AvatarId = 1;

/** Пресеты аватаров (Art §4, тема «Зал Мастера»). Картинки — `components/profile/Avatar.tsx`. */
export const AVATARS: readonly { id: AvatarId; name: string }[] = [
  { id: 1, name: 'Рыцарь' },
  { id: 2, name: 'Маг' },
  { id: 3, name: 'Плут' },
];

/** «Игрок #NNN», NNN — 100–999, как у сервера при `POST /auth/guest`. */
export function randomGuestName(random: () => number = Math.random): string {
  return `Игрок #${100 + Math.floor(random() * 900)}`;
}

const CONTROL = /[\u0000-\u001f\u007f-\u009f]/g;

/** Длина в символах Unicode, а не в UTF-16 (эмодзи = 1). */
export const nameLength = (s: string): number => [...s].length;

/** Ник как его хранит сервер: без управляющих символов, обрезан по краям. */
export function cleanName(raw: string): string {
  return raw.replace(CONTROL, '').trim();
}

/** Ошибка валидации ника или null (контракт: 1–16 символов после trim). */
export function nameError(raw: string): string | null {
  const name = cleanName(raw);
  if (name.length === 0) return 'Введите ник';
  if (nameLength(name) > NAME_MAX) return `Не длиннее ${NAME_MAX} символов`;
  return null;
}

export const isAvatarId = (v: unknown): v is AvatarId => AVATAR_IDS.includes(v as AvatarId);
