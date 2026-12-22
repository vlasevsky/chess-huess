import type { Profile, UpdateProfileRequest } from '@chess/contract';
import { api, currentAuth } from '@/features/online/api';
import { serverAvatar } from './profile';
import { getProfile, useProfile } from './profileStore';

/** Профиль с сервера → на устройство. Монстр, которого сервер не знает, остаётся, пока аватар не сменили в другом месте. */
export function adoptServer({ displayName, avatar }: Pick<Profile, 'displayName' | 'avatar'>): void {
  const local = getProfile().avatar;
  useProfile.getState().setProfile({ displayName, avatar: serverAvatar(local) === avatar ? local : avatar });
}

/** Поля, которые на сервере отличаются от локального профиля. */
export function profileDiff(server: Pick<Profile, 'displayName' | 'avatar'> | null | undefined): UpdateProfileRequest {
  const local = getProfile();
  const diff: UpdateProfileRequest = {};
  if (server?.displayName !== local.displayName) diff.displayName = local.displayName;
  const avatar = serverAvatar(local.avatar);
  if (server?.avatar !== avatar) diff.avatar = avatar;
  return diff;
}

/** Аккаунт, чей профиль уже загружен на этой странице: хватает одного `GET /me`. */
let loadedFor: string | null = null;

let chain: Promise<unknown> = Promise.resolve();

/**
 * Ставит работу с профилем в общую очередь. Вход и регистрация идут через неё же: иначе синхронизация,
 * начатая сменой сессии, успеет взять с сервера ник по умолчанию раньше, чем туда уйдёт ник гостя.
 */
export function inProfileQueue<T>(job: () => Promise<T>): Promise<T> {
  const next = chain.then(job);
  chain = next.catch(() => {});
  return next;
}

async function run(): Promise<void> {
  try {
    const me = await api.me();
    if (!me.isGuest) {
      if (loadedFor === me.id) return;
      const fresh = await api.fetchMe();
      if (currentAuth()?.profile.id !== me.id) return; // пока летел ответ, игрок вышел
      loadedFor = me.id;
      adoptServer(fresh);
      return;
    }
    const diff = profileDiff(me);
    if (Object.keys(diff).length > 0) await api.updateMe(diff);
  } catch (e) {
    console.warn('Профиль не синхронизирован с сервером', e);
  }
}

/**
 * Гость: переносит ник и аватар из localStorage на сервер (`PATCH /me`), чтобы их увидел соперник.
 * Аккаунт: наоборот, один раз за страницу берёт их с сервера (контракт §3, «Источник истины»).
 * Не бросает: у гостя локальный профиль — источник истины, без сервера он просто не уходит сопернику.
 * Вызовы идут по очереди, поэтому сохранение во время синхронизации не теряется.
 * `createGuest: false` — не заводить гостя ради синхронизации (сохранение в модалке до первой онлайн-партии).
 */
export function syncProfile({ createGuest = true } = {}): Promise<void> {
  if (!createGuest && !currentAuth()) return chain.then(() => {});
  return inProfileQueue(run);
}
