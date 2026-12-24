'use client';

import type { Challenge, Color } from '@chess/contract';
import Link from 'next/link';
import { Avatar } from '@/components/profile/Avatar';
import { CloseIcon } from '@/components/ui/icons';
import { challengeError } from '@/features/friends/errors';
import { useFriends, type Notice } from '@/features/friends/friendStore';
import { timeControlText } from '@/features/online/clock';
import { useOnlineStore } from '@/features/online/onlineStore';
import { colorName } from '@/features/online/texts';
import { useRated } from '@/features/rated/ratedStore';
import { SearchNotice } from './SearchNotice';
import { useAction } from './useAction';
import { useCountdown } from './useCountdown';

/**
 * Вызовы на любом экране: стоят в панели под шапкой и сдвигают её содержимое, поэтому доску и кнопки
 * партии не закрывают никогда.
 */
export function FriendNotices() {
  const challenges = useFriends((s) => s.data.challenges);
  const notices = useFriends((s) => s.notices);
  const playerId = useFriends((s) => s.playerId);
  return (
    <div className="fr-notices" aria-live="polite">
      <SearchNotice />
      {notices.map((n) => (
        <ClosedNotice key={n.id} notice={n} />
      ))}
      {challenges.map((c) =>
        c.to.id === playerId ? <IncomingChallenge key={c.id} challenge={c} /> : <OutgoingChallenge key={c.id} challenge={c} />,
      )}
    </div>
  );
}

/** Есть ли что показать: точка на «Ещё» в партии на телефоне (CHE-245). */
export function useHasNotices(): boolean {
  const friends = useFriends((s) => s.data.challenges.length + s.notices.length > 0);
  const here = useOnlineStore((s) => s.game?.id ?? null);
  const rated = useRated((s) => s.search !== null || (s.gameId !== null && s.gameId !== here));
  return friends || rated;
}

/** «вы играете белыми» — цвет в вызове всегда цвет вызвавшего. */
function myColorText(c: Challenge, incoming: boolean): string {
  if (c.color === 'random') return 'цвет случайный';
  const mine: Color = (c.color === 'w') === incoming ? 'b' : 'w';
  return `вы играете ${colorName(mine, 'inst')}`;
}

function Terms({ challenge, incoming }: { challenge: Challenge; incoming: boolean }) {
  const left = useCountdown(challenge.expiresAt);
  return (
    <p>
      {timeControlText(challenge.timeControl)}, {myColorText(challenge, incoming)}
      <span className="fr-left" title="Сколько ещё действует вызов" aria-hidden>
        {left}
      </span>
    </p>
  );
}

function IncomingChallenge({ challenge: c }: { challenge: Challenge }) {
  const { busy, error, run } = useAction(challengeError);
  const playing = useOnlineStore((s) => s.phase === 'playing');
  const { accept, dismiss } = useFriends.getState();
  return (
    <section className="fr-notice in" aria-label={`Вызов от ${c.from.displayName}`} data-testid="challenge-in">
      <Avatar id={c.from.avatar} size={44} />
      <div className="fr-notice-main">
        <b>{c.from.displayName} зовёт сыграть</b>
        <Terms challenge={c} incoming />
      </div>
      <div className="row">
        <button type="button" className="btn fr-yes" disabled={busy || playing} onClick={() => void run(() => accept(c.id))}>
          Принять
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => void run(() => dismiss(c))}>
          Отклонить
        </button>
      </div>
      {playing && <p className="fr-notice-note">Принять можно после этой партии.</p>}
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function OutgoingChallenge({ challenge: c }: { challenge: Challenge }) {
  const { busy, error, run } = useAction(challengeError);
  return (
    <section className="fr-notice" aria-label={`Вызов для ${c.to.displayName}`} data-testid="challenge-out">
      <Avatar id={c.to.avatar} size={44} />
      <div className="fr-notice-main">
        <b>Ждём ответа: {c.to.displayName}</b>
        <Terms challenge={c} incoming={false} />
      </div>
      <button
        type="button"
        className="btn fr-cancel"
        disabled={busy}
        onClick={() => void run(() => useFriends.getState().dismiss(c))}
      >
        Отменить
      </button>
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

const CLOSED: Record<Notice['kind'], string> = {
  accepted: 'Вызов принят',
  declined: 'Вызов отклонён',
  expired: 'Вызов остался без ответа',
};

function ClosedNotice({ notice: n }: { notice: Notice }) {
  const close = () => useFriends.getState().closeNotice(n.id);
  return (
    <section className="fr-notice closed" data-testid="challenge-closed">
      <div className="fr-notice-main">
        <b>{CLOSED[n.kind]}</b>
        <p>{n.name}</p>
      </div>
      {n.gameId && (
        <Link className="btn fr-yes" href={`/play/${n.gameId}`} onClick={close}>
          Открыть партию
        </Link>
      )}
      <button type="button" className="x" aria-label="Закрыть уведомление" onClick={close}>
        <CloseIcon size={18} />
      </button>
    </section>
  );
}
