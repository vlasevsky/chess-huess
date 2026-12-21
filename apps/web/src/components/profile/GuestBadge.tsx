'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { AccountDialogs } from '@/components/account/AccountDialogs';
import { watchProfile } from '@/features/account/account';
import { useAccountDialog } from '@/features/account/accountDialog';
import { useSession } from '@/features/account/useSession';
import { watchTransfer } from '@/features/history/transfer';
import { useProfile } from '@/features/profile/profileStore';
import { syncProfile } from '@/features/profile/sync';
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
  const accountId = status === 'account' ? profile.id : null;
  useEffect(watchProfile, []);
  // Партии с ИИ из браузера уходят в аккаунт с любого экрана.
  useEffect(watchTransfer, []);
  // Аккаунт: ник и аватар могли поменять на другом устройстве.
  useEffect(() => {
    if (accountId) void syncProfile({ createGuest: false });
  }, [accountId]);
  return (
    <>
      <button
        type="button"
        className={`guest guest-icon${expired ? ' alert' : ''}`}
        aria-haspopup="dialog"
        aria-label={client ? `Профиль: ${name}${expired ? ', войдите снова' : ''}` : 'Профиль'}
        title={client ? `${name} — профиль и настройки` : 'Профиль и настройки'}
        onClick={() => useAccountDialog.getState().openProfile()}
      >
        <Avatar id={client ? avatar : 1} size={34} />
      </button>
      <AccountDialogs />
    </>
  );
}
