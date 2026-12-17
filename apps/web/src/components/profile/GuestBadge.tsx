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

/** Плашка гостя в шапке (UX/UI §3.1): аватар + ник, клик открывает профиль и настройки. */
export function GuestBadge() {
  const name = useProfile((s) => s.displayName);
  const avatar = useProfile((s) => s.avatar);
  const client = useIsClient();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="guest-badge"
        aria-haspopup="dialog"
        aria-label={client ? `Профиль: ${name}` : 'Профиль'}
        onClick={() => setOpen(true)}
      >
        <Avatar id={client ? avatar : null} size={28} />
        <span className="guest-name">{client ? name : ' '}</span>
      </button>
      {open && <ProfileModal onClose={() => setOpen(false)} />}
    </>
  );
}

/** Кнопка настроек в панели партии: та же модалка (заменила временный переключатель автоферзя). */
export function SettingsButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        Настройки
      </button>
      {open && <ProfileModal onClose={() => setOpen(false)} />}
    </>
  );
}
