'use client';

import type { FriendAction, FriendRelation, PlayerInfo } from '@chess/contract';
import { AddFriendIcon } from '@/components/ui/icons';
import { useAccountDialog } from '@/features/account/accountDialog';
import { useSession } from '@/features/account/useSession';
import { friendError } from '@/features/friends/errors';
import { relationOf, useFriends } from '@/features/friends/friendStore';
import { useAction } from './useAction';

/** Кнопки по отношению к игроку: добавить, ответить на заявку, сыграть. Гостя зовут зарегистрироваться. */
export function RelationActions({
  player,
  initial = null,
  requestsOpen = true,
  onPlay,
  full = false,
}: {
  player: PlayerInfo;
  /** Что ответил сервер, пока список друзей не загружен. */
  initial?: FriendRelation | null;
  requestsOpen?: boolean;
  onPlay: () => void;
  /** Страница игрока: кнопки во всю ширину и с пояснениями. */
  full?: boolean;
}) {
  const session = useSession();
  const relation = useFriends((s) => relationOf(s, player.id)) ?? initial;
  const waiting = useFriends((s) => {
    const open = s.data.challenges.find((c) => c.from.id === player.id || c.to.id === player.id);
    if (!open) return null;
    return open.from.id === player.id ? 'Зовёт вас' : 'Ждём ответа';
  });
  const { busy, error, run } = useAction(friendError);
  const act = (action: FriendAction) => void run(() => useFriends.getState().act(player.id, action));
  const main = `btn ${full ? 'primary block' : 'gold'}`;
  const side = `btn${full ? ' block' : ''}`;
  const name = player.displayName;

  let buttons;
  if (session.status !== 'account') {
    buttons = (
      <button
        type="button"
        className={main}
        aria-label={`${session.status === 'expired' ? 'Войти' : 'Создать аккаунт'} и добавить: ${name}`}
        onClick={() => useAccountDialog.getState().openAuth(session.status === 'expired' ? 'login' : 'register')}
      >
        {!full && <AddFriendIcon />}
        {full ? (session.status === 'expired' ? 'Войти и добавить' : 'Создать аккаунт') : 'Добавить'}
      </button>
    );
  } else if (relation === 'friend') {
    buttons = (
      <button type="button" className={main} disabled={waiting !== null} aria-label={`${waiting ?? 'Сыграть'}: ${name}`} onClick={onPlay}>
        {waiting ?? 'Сыграть'}
      </button>
    );
  } else if (relation === 'incoming') {
    buttons = (
      <>
        <button type="button" className={full ? main : 'btn fr-yes'} disabled={busy} aria-busy={busy} aria-label={`Принять заявку: ${name}`} onClick={() => act('accept')}>
          {full ? 'Принять заявку' : 'Принять'}
        </button>
        <button type="button" className={side} disabled={busy} aria-label={`Отклонить заявку: ${name}`} onClick={() => act('decline')}>
          Отклонить
        </button>
      </>
    );
  } else if (relation === 'outgoing') {
    buttons = (
      <button type="button" className={side} disabled={busy} aria-label={`Отозвать заявку: ${name}`} onClick={() => act('cancel')}>
        Отозвать
      </button>
    );
  } else if (relation === 'blocked') {
    buttons = (
      <button type="button" className={side} disabled={busy} aria-label={`Разблокировать: ${name}`} onClick={() => act('unblock')}>
        Разблокировать
      </button>
    );
  } else if (relation === 'none') {
    buttons = requestsOpen ? (
      <button type="button" className={main} disabled={busy} aria-busy={busy} aria-label={`Добавить в друзья: ${name}`} onClick={() => act('request')}>
        {!full && <AddFriendIcon />}
        {full ? 'Добавить в друзья' : 'Добавить'}
      </button>
    ) : (
      full && <p className="hint-text">Игрок не принимает заявки в друзья.</p>
    );
  }
  return (
    <div className={full ? 'fr-acts full' : 'fr-acts'}>
      {full && session.status !== 'account' && <p className="hint-text">Чтобы добавить игрока в друзья, нужен аккаунт.</p>}
      {buttons}
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
