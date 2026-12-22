'use client';

import { useAccountDialog } from '@/features/account/accountDialog';
import { useSession } from '@/features/account/useSession';
import { useProfile } from '@/features/profile/profileStore';
import { RatingLine } from '@/features/rated/RatingLine';
import { useRatedEnabled } from '@/features/rated/useRatedEnabled';
import { Avatar } from './Avatar';
import { useIsClient } from './GuestBadge';

/** Кто я: аватар, ник, имя для друзей. «Изменить» открывает модалку профиля. */
export function PlayerCard() {
  const name = useProfile((s) => s.displayName);
  const avatar = useProfile((s) => s.avatar);
  const client = useIsClient();
  const session = useSession();
  const rated = useRatedEnabled();
  return (
    <header className="player-card">
      <Avatar id={client ? avatar : 1} size={60} />
      <div className="player-who">
        <h1 className="h2">{client ? name : 'Игрок'}</h1>
        <p>
          <span>{client && session.status === 'account' ? `@${session.profile.username}` : 'Гость'}</span>
          <button type="button" className="link-btn" onClick={() => useAccountDialog.getState().openProfile()}>
            Изменить
          </button>
        </p>
        {client && rated && session.status === 'account' && <RatingLine player={session.profile} />}
      </div>
    </header>
  );
}
