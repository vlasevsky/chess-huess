import type { AvatarId } from '@chess/contract';
import { FIRST_MONSTER, monsterByNo } from '@/features/album/albumStore';

/** Профиль гостя на клиенте (контракт §3, «Профиль гостя»). Источник истины — localStorage. */
export interface GuestProfile {
  displayName: string;
  /** Номер монстра альбома (CHE-181). */
  avatar: number;
}

export const NAME_MAX = 16;
export const DEFAULT_AVATAR = FIRST_MONSTER;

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

export const isAvatar = (v: unknown): v is number => monsterByNo(v as number) !== undefined;

/** Контракт разрешает 1–20, но сервер до CHE-186 принимает только 1–3: остальных видно лишь на этом устройстве. */
const SERVER_AVATARS: readonly number[] = [1, 2, 3] satisfies AvatarId[];
export const isSharedAvatar = (no: number): no is AvatarId => SERVER_AVATARS.includes(no);

/** Что уходит на сервер вместо выбранного монстра: незнакомый серверу номер отклонил бы весь `PATCH /me` с ником. */
export const serverAvatar = (no: number): AvatarId => (isSharedAvatar(no) ? no : 1);
