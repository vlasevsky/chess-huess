'use client';

import { ProfileModal } from '@/components/profile/ProfileModal';
import { useAccountDialog } from '@/features/account/accountDialog';
import { useSession } from '@/features/account/useSession';
import { AuthModal } from './AuthModal';

/** Окна профиля и входа: одна пара на экран (AppShell). Вход из профиля ложится поверх него. */
export function AccountDialogs() {
  const { view, mode, welcome, overProfile, close, closeAll, openProfile } = useAccountDialog();
  const session = useSession();
  // Вошли — профиль гостя под окном входа больше не нужен.
  const profile = view === 'profile' || (view === 'auth' && overProfile && session.status !== 'account');
  return (
    <>
      {/* Сменился игрок — черновик профиля начинается заново. */}
      {profile && <ProfileModal key={session.profile?.id ?? session.status} welcome={welcome} onClose={close} />}
      {view === 'auth' && (
        <AuthModal initialMode={mode} onClose={close} onDone={(created) => (created ? openProfile({ welcome: true }) : closeAll())} />
      )}
    </>
  );
}
