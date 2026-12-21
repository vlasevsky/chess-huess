'use client';

import { useState, useSyncExternalStore } from 'react';
import { ChevronIcon } from '@/components/ui/icons';
import { useProfile } from '@/features/profile/profileStore';
import { Avatar } from './Avatar';
import { ProfileModal } from './ProfileModal';

const noop = () => () => {};
/** true только в браузере: профиль живёт в localStorage, на сервере его нет (иначе расхождение гидрации). */
export const useIsClient = () =>
  useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );

/** Плашка гостя в шапке панели (UX/UI §3.1): аватар + ник + шеврон, клик открывает профиль и настройки. */
export function GuestBadge() {
  const name = useProfile((s) => s.displayName);
  const avatar = useProfile((s) => s.avatar);
  const client = useIsClient();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="guest"
        aria-haspopup="dialog"
        aria-label={client ? `Профиль: ${name}` : 'Профиль'}
        onClick={() => setOpen(true)}
      >
        <Avatar id={client ? avatar : 1} size={34} />
        <span className="guest-name">{client ? name : 'Профиль'}</span>
        <ChevronIcon />
      </button>
      {open && <ProfileModal onClose={() => setOpen(false)} />}
    </>
  );
}
