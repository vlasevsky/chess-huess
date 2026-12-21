'use client';

import type { PlayerInfo } from '@chess/contract';
import Link from 'next/link';
import { AddFriendIcon, CheckIcon } from '@/components/ui/icons';
import { useAccountDialog } from '@/features/account/accountDialog';
import { useSession } from '@/features/account/useSession';
import { friendError } from '@/features/friends/errors';
import { relationOf, useFriends } from '@/features/friends/friendStore';
import { useAction } from './useAction';

/** «Добавить в друзья» после онлайн-партии. Гостя кнопка зовёт зарегистрироваться; соперника-гостя добавить нельзя. */
export function AddOpponent({ player }: { player: PlayerInfo | null }) {
  const session = useSession();
  const relation = useFriends((s) => (player ? relationOf(s, player.id) : null));
  const { busy, error, run } = useAction(friendError);
  if (!player || player.isGuest) return null;
  const account = session.status === 'account';
  if (account && (relation === null || relation === 'friend' || relation === 'blocked' || relation === 'self')) return null;
  if (account && relation === 'outgoing') {
    return (
      <p className="fr-sent" role="status">
        <CheckIcon size={16} /> Заявка отправлена.{' '}
        <Link className="link-btn" href="/friends">
          К друзьям
        </Link>
      </p>
    );
  }
  const add = () => {
    if (!account) useAccountDialog.getState().openAuth(session.status === 'expired' ? 'login' : 'register');
    // Соперник уже прислал заявку: «добавить» её и примет.
    else void run(() => useFriends.getState().act(player.id, 'request'));
  };
  return (
    <>
      <button type="button" className="btn block" disabled={busy} onClick={add}>
        <AddFriendIcon />
        {account && relation === 'incoming' ? 'Принять заявку в друзья' : 'Добавить в друзья'}
      </button>
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
