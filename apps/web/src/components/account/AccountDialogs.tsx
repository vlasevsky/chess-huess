'use client';

import { ProfileModal } from '@/components/profile/ProfileModal';
import { useAccountDialog } from '@/features/account/accountDialog';
import { useSession } from '@/features/account/useSession';
import { AuthModal } from './AuthModal';

/** Модалки профиля и входа: одна пара на экран, рядом с плашкой гостя. */
export function AccountDialogs() {
  const { view, mode, welcome, close, openProfile } = useAccountDialog();
  const session = useSession();
  // Сменился игрок — черновик профиля начинается заново.
  if (view === 'profile') return <ProfileModal key={session.profile?.id ?? session.status} welcome={welcome} onClose={close} />;
  if (view === 'auth') {
    return <AuthModal initialMode={mode} onClose={close} onDone={(created) => (created ? openProfile({ welcome: true }) : close())} />;
  }
  return null;
}
