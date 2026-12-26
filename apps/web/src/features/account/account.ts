import type { LoginRequest, Profile, RegisterRequest, UpdateProfileRequest } from '@chess/contract';
import { dropHistoryOf } from '@/features/history/historyStore';
import { dropGuestHome, dropHomeOf } from '@/features/home/homeStore';
import { api, authApi } from '@/features/online/api';
import { useMoveCheck } from '@/features/moveCheck/moveCheckStore';
import { useOnlineStore } from '@/features/online/onlineStore';
import { DEFAULT_AVATAR, randomGuestName } from '@/features/profile/profile';
import { PROFILE_KEY, useProfile } from '@/features/profile/profileStore';
import { adoptServer, inProfileQueue, profileDiff } from '@/features/profile/sync';
import { resetLocalProgress, savePendingGuestImport } from '@/features/progress/guestSnapshot';
import { isAccountSession, loadAccountProgress, useProgressSync } from '@/features/progress/progressSync';
import { rehydrate } from '@/features/shop/syncTabs';

/**
 * Вход, регистрация и выход вместе с локальным профилем (контракт §3, «Источник истины»):
 * у гостя ник и аватар живут в localStorage, у аккаунта — на сервере.
 */

/** Пока игрок ждёт соперника или играет онлайн, менять игрока нельзя: партия останется без него. */
export const useAccountLocked = () => useOnlineStore((s) => s.phase === 'waiting' || s.phase === 'playing');

/** Экран онлайн-партии открыт под прежним игроком: открываем её заново. */
function reopenGame() {
  const { gameId, code, open } = useOnlineStore.getState();
  if (gameId) void open(gameId, code);
}

const adopt = ({ displayName, avatar }: Profile) => useProfile.getState().setProfile({ displayName, avatar });

/** Новый аккаунт получает ник и аватар гостя. Не вышло — на сервере останутся его значения. */
async function pushLocal(profile: Profile) {
  const diff = profileDiff(profile);
  if (Object.keys(diff).length === 0) return;
  try {
    await api.updateMe(diff);
  } catch (e) {
    console.warn('Ник и аватар не перенесены в аккаунт', e);
    adopt(profile);
  }
}

export async function register(req: RegisterRequest): Promise<void> {
  if (!isAccountSession()) savePendingGuestImport();
  await inProfileQueue(async () => pushLocal((await authApi.register(req)).profile));
  void loadAccountProgress({ force: true });
  reopenGame();
}

export async function login(req: LoginRequest): Promise<void> {
  if (!isAccountSession()) savePendingGuestImport();
  await inProfileQueue(async () => adopt((await authApi.login(req)).profile));
  void loadAccountProgress({ force: true });
  reopenGame();
}

/** `true` — аккаунт создан сейчас. */
export async function signInWithGoogle(idToken: string): Promise<boolean> {
  if (!isAccountSession()) savePendingGuestImport();
  const created = await inProfileQueue(async () => {
    const r = await authApi.google(idToken);
    if (r.created) await pushLocal(r.profile);
    else adopt(r.profile);
    return r.created;
  });
  void loadAccountProgress({ force: true });
  reopenGame();
  return created;
}

/** Профиль аккаунта: сначала сервер, потом устройство. Бросает при ошибке. */
export async function saveAccount(req: UpdateProfileRequest): Promise<void> {
  if (Object.keys(req).length > 0) adoptServer(await api.updateMe(req));
}

/** Выход, а при истёкшей сессии — «продолжить гостем»: на устройстве начинает новый игрок (CHE-229). */
export function logout(): void {
  useProfile.getState().setProfile({ displayName: randomGuestName(), avatar: DEFAULT_AVATAR });
  dropGuestHome();
  resetLocalProgress();
  useMoveCheck.getState().bind(null);
  useProgressSync.getState().reset();
  authApi.logout();
  reopenGame();
}

/** Удаляет аккаунт на сервере, потом его следы в браузере. Бросает при ошибке: аккаунт тогда на месте. */
export async function deleteAccount(onDeleted: () => void): Promise<void> {
  const { id } = await api.me();
  await api.deleteMe();
  onDeleted();
  dropHistoryOf(id);
  dropHomeOf(id);
  logout();
}

/** Ник и аватар, сохранённые в соседней вкладке (в т. ч. при входе и выходе), видны и здесь. */
export function watchProfile(): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === PROFILE_KEY && e.newValue) rehydrate(useProfile);
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}
