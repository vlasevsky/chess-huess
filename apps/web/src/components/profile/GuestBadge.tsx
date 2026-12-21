'use client';

import { useState, useSyncExternalStore } from 'react';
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

/** Аватар гостя в шапке панели: компактная круглая кнопка, ник и настройки внутри модалки профиля. */
export function GuestBadge() {
  const name = useProfile((s) => s.displayName);
  const avatar = useProfile((s) => s.avatar);
  const client = useIsClient();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="guest guest-icon"
        aria-haspopup="dialog"
        aria-label={client ? `Профиль: ${name}` : 'Профиль'}
        title={client ? `${name} — профиль и настройки` : 'Профиль и настройки'}
        onClick={() => setOpen(true)}
      >
        <Avatar id={client ? avatar : 1} size={34} />
      </button>
      {open && <ProfileModal onClose={() => setOpen(false)} />}
    </>
  );
}
