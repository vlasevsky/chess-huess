'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { watchProfile } from '@/features/account/account';
import { useAccountDialog } from '@/features/account/accountDialog';
import { useSession } from '@/features/account/useSession';
import { watchTransfer } from '@/features/history/transfer';
import { useProfile } from '@/features/profile/profileStore';
import { syncProfile } from '@/features/profile/sync';
import { loadAccountProgress, watchAccountProgress } from '@/features/progress/progressSync';
import { Avatar } from './Avatar';

const noop = () => () => {};
/** true только в браузере: профиль живёт в localStorage, на сервере его нет (иначе расхождение гидрации). */
export const useIsClient = () =>
  useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );

/** Аватар игрока в шапке панели: компактная круглая кнопка; ник, аккаунт и настройки — в модалке профиля. */
export function GuestBadge() {
  const name = useProfile((s) => s.displayName);
  const avatar = useProfile((s) => s.avatar);
  const client = useIsClient();
  const { status, profile } = useSession();
  const expired = status === 'expired';
  const guestUnsaved = client && status !== 'account' && !expired;
  const accountId = status === 'account' ? profile.id : null;
  useEffect(watchProfile, []);
  // Партии с ИИ из браузера уходят в аккаунт с любого экрана.
  useEffect(watchTransfer, []);
  // Прогресс и настройки аккаунта синхронизируются между вкладками (CHE-228).
  useEffect(watchAccountProgress, []);
  // Аккаунт: ник, аватар и прогресс могли поменять на другом устройстве.
  useEffect(() => {
    if (accountId) {
      void syncProfile({ createGuest: false });
      void loadAccountProgress();
    }
  }, [accountId]);
  return (
    <button
      type="button"
      className={`guest guest-icon${expired ? ' alert' : ''}`}
      aria-haspopup="dialog"
      aria-label={client ? `Профиль: ${name}${expired ? ', войдите снова' : ''}` : 'Профиль'}
      title={guestUnsaved ? `${name} — прогресс не сохранён` : `${name} — профиль и настройки`}
      onClick={() => useAccountDialog.getState().openProfile()}
    >
      <Avatar id={client ? avatar : 1} size={34} />
      {guestUnsaved && (
        <span className="guest-warn-dot" aria-hidden title="Прогресс не сохранён" data-testid="guest-unsaved-badge">
          !
        </span>
      )}
    </button>
  );
}
