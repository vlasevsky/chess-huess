import type { Profile, UpdateProfileRequest } from '@chess/contract';
import { api, currentAuth } from '@/features/online/api';
import { getProfile } from './profileStore';

/** Поля, которые на сервере отличаются от локального профиля. */
export function profileDiff(server: Pick<Profile, 'displayName' | 'avatar'> | null | undefined): UpdateProfileRequest {
  const local = getProfile();
  const diff: UpdateProfileRequest = {};
  if (server?.displayName !== local.displayName) diff.displayName = local.displayName;
  if (server?.avatar !== local.avatar) diff.avatar = local.avatar;
  return diff;
}

let chain: Promise<void> = Promise.resolve();

async function run(): Promise<void> {
  try {
    const me = await api.me();
    const diff = profileDiff(me);
    if (Object.keys(diff).length > 0) await api.updateMe(diff);
  } catch (e) {
    console.warn('Профиль не синхронизирован с сервером', e);
  }
}

/**
 * Переносит ник и аватар из localStorage на сервер (`PATCH /me`), чтобы их увидел соперник.
 * Не бросает: локальный профиль — источник истины, без сервера он просто не уходит сопернику.
 * Вызовы идут по очереди, поэтому сохранение во время синхронизации не теряется.
 * `createGuest: false` — не заводить гостя ради синхронизации (сохранение в модалке до первой онлайн-партии).
 */
export function syncProfile({ createGuest = true } = {}): Promise<void> {
  if (!createGuest && !currentAuth()) return chain;
  chain = chain.then(run);
  return chain;
}
