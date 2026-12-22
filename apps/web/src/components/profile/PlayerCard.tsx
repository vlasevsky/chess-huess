'use client';

import { useAccountDialog } from '@/features/account/accountDialog';
import { useSession } from '@/features/account/useSession';
import { FULL_ALBUM, useAlbumRewards } from '@/features/album/albumRewards';
import { useProfile } from '@/features/profile/profileStore';
import { Avatar } from './Avatar';
import { useIsClient } from './GuestBadge';

/** Кто я: аватар, ник, имя для друзей. «Изменить» открывает модалку профиля. */
export function PlayerCard() {
  const name = useProfile((s) => s.displayName);
  const avatar = useProfile((s) => s.avatar);
  const client = useIsClient();
  const fullAlbum = useAlbumRewards((s) => s.claimed.includes(FULL_ALBUM));
  const session = useSession();
  return (
    <header className="player-card">
      <Avatar id={client ? avatar : 1} size={60} />
      <div className="player-who">
        <div className="player-name">
          <h1 className="h2">{client ? name : 'Игрок'}</h1>
          {client && fullAlbum && (
            <span className="album-badge">
              <img src="/assets/theme/album/icon.webp" alt="" width={18} height={18} draggable={false} />
              Полный альбом
            </span>
          )}
        </div>
        <p>
          <span>{client && session.status === 'account' ? `@${session.profile.username}` : 'Гость'}</span>
          <button type="button" className="link-btn" onClick={() => useAccountDialog.getState().openProfile()}>
            Изменить
          </button>
        </p>
      </div>
    </header>
  );
}
