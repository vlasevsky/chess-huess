'use client';

import type { PublicProfile, UUID } from '@chess/contract';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { GameBoard } from '@/components/board/GameBoard';
import { useBoardStore } from '@/components/board/game/boardStore';
import { RelationActions } from '@/components/friends/RelationActions';
import { useAction } from '@/components/friends/useAction';
import { ConfirmButton } from '@/components/game/ConfirmButton';
import { AppShell, PanelBody, PanelFoot } from '@/components/layout/AppShell';
import { Avatar } from '@/components/profile/Avatar';
import { AlertIcon, BackIcon } from '@/components/ui/icons';
import { useAccountDialog } from '@/features/account/accountDialog';
import { useSession } from '@/features/account/useSession';
import { NO_FILTER, withMoves, type HistoryFilter } from '@/features/history/entries';
import { Filters, GameList, StatsTable } from '@/features/history/HistoryList';
import { HistoryReview } from '@/features/history/HistoryReview';
import type { HistoryEntry } from '@/features/history/historyStore';
import { usePlayerHistory } from '@/features/history/useHistory';
import { api, errorCode } from '@/features/online/api';
import { RatingLine } from '@/features/rated/RatingLine';
import { useRatedEnabled } from '@/features/rated/useRatedEnabled';
import { ChallengeSetup, OnlineStatus } from './ChallengeSetup';
import { friendError } from './errors';
import { relationOf, useFriends } from './friendStore';

/** /player/{id} — страница игрока, она же ссылка «добавь меня». */
export function PlayerScreen({ playerId }: { playerId: UUID }) {
  const session = useSession();
  const relation = useFriends((s) => relationOf(s, playerId));
  const [loaded, setLoaded] = useState<{ id: UUID; profile: PublicProfile | null; error: string | null } | null>(null);
  const [view, setView] = useState<'profile' | 'challenge'>('profile');
  const [selected, setSelected] = useState<HistoryEntry | null>(null);
  const [filter, setFilter] = useState<HistoryFilter>(NO_FILTER);
  const me = session.profile?.id;

  const [attempt, setAttempt] = useState(0);
  /** Попытка, на которую ответ уже пришёл: пока она не последняя, идёт загрузка. */
  const [answered, setAnswered] = useState(-1);
  // Стали друзьями или перестали, вошли в аккаунт — игрок мог открыть или закрыть историю.
  useEffect(() => {
    let stale = false;
    api.player(playerId).then(
      (profile) => {
        if (stale) return;
        setLoaded({ id: playerId, profile, error: null });
        setAnswered(attempt);
      },
      (e: unknown) => {
        if (stale) return;
        const error = errorCode(e);
        // Обрыв связи не стирает уже открытую страницу.
        setLoaded((was) => (error === 'network' && was?.id === playerId && was.profile ? was : { id: playerId, profile: null, error }));
        setAnswered(attempt);
      },
    );
    return () => {
      stale = true;
    };
  }, [playerId, relation, me, attempt]);

  useEffect(() => {
    if (selected) return;
    const board = useBoardStore.getState();
    board.setOnSquare(null);
    board.loadMoves([]);
  }, [selected]);

  if (selected) return <HistoryReview entry={selected} own={me === playerId} onBack={() => setSelected(null)} />;

  const current = loaded?.id === playerId ? loaded : null;
  let panel: ReactNode;
  if (!current) panel = <Loading />;
  else if (!current.profile) panel = <Missing error={current.error ?? 'network'} loading={answered !== attempt} onRetry={() => setAttempt((n) => n + 1)} />;
  else if (view === 'challenge' && relation === 'friend') {
    panel = <ChallengeSetup player={current.profile.player} onBack={() => setView('profile')} />;
  } else {
    panel = (
      <Profile
        profile={current.profile}
        filter={filter}
        onFilter={setFilter}
        onPlay={() => setView('challenge')}
        onOpen={(e) => setSelected(withMoves(e))}
      />
    );
  }
  return <AppShell boardRole="decor" board={<GameBoard orientation="w" />} panelLabel="Профиль игрока" panel={panel} />;
}

function Profile({
  profile,
  filter,
  onFilter,
  onPlay,
  onOpen,
}: {
  profile: PublicProfile;
  filter: HistoryFilter;
  onFilter: (f: HistoryFilter) => void;
  onPlay: () => void;
  onOpen: (e: HistoryEntry) => void;
}) {
  const { player, stats } = profile;
  const session = useSession();
  const relation = useFriends((s) => relationOf(s, player.id)) ?? profile.relation;
  const friend = useFriends((s) => s.data.friends.find((f) => f.player.id === player.id));
  const history = usePlayerHistory(stats ? player.id : null, stats, filter);
  const self = relation === 'self';
  const rated = useRatedEnabled();
  return (
    <>
      <PanelBody>
        <Link className="back" href="/friends">
          <BackIcon />
          Друзья
        </Link>
        <header className="player-card">
          <Avatar id={player.avatar} size={60} />
          <div className="player-who">
            <h1 className="h2">{player.displayName}</h1>
            <p>
              <span>@{player.username}</span>
              {friend && <OnlineStatus online={friend.online} />}
            </p>
            {rated && <RatingLine player={player} />}
          </div>
        </header>
        {self && <p className="hint-text">Так вашу страницу видят друзья.</p>}
        {stats ? (
          <>
            <StatsTable stats={stats} failed={false} />
            <div className="group">
              <h2 className="label">Партии</h2>
              <Filters value={filter} onChange={onFilter} />
              <GameList history={history} filter={filter} onOpen={onOpen} emptyHint="Законченные партии появятся здесь." />
            </div>
          </>
        ) : (
          <div className="empty-card">
            <b>История скрыта</b>
            <p>{relation === 'friend' ? 'Игрок никому не показывает партии и счёт.' : 'Партии и счёт могут видеть только друзья игрока.'}</p>
          </div>
        )}
        {session.status === 'account' && !self && relation !== 'blocked' && <Danger playerId={player.id} friend={relation === 'friend'} />}
      </PanelBody>
      <PanelFoot>
        {self ? (
          <Link className="btn primary block" href="/profile">
            Мой профиль
          </Link>
        ) : (
          <RelationActions full player={player} initial={profile.relation} requestsOpen={profile.requestsOpen} onPlay={onPlay} />
        )}
      </PanelFoot>
    </>
  );
}

function Danger({ playerId, friend }: { playerId: UUID; friend: boolean }) {
  const { busy, error, run } = useAction(friendError);
  const { act } = useFriends.getState();
  return (
    <div className="group">
      <div className="row">
        {friend && (
          <ConfirmButton
            label="Убрать из друзей"
            confirmLabel="Точно убрать?"
            disabled={busy}
            onConfirm={() => void run(() => act(playerId, 'remove'))}
          />
        )}
        <ConfirmButton
          danger
          label="Заблокировать"
          confirmLabel="Точно?"
          disabled={busy}
          onConfirm={() => void run(() => act(playerId, 'block'))}
        />
      </div>
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function Loading() {
  return (
    <PanelBody>
      <div className="loading" role="status">
        <span className="spin" aria-hidden />
        Загружаем профиль игрока…
      </div>
    </PanelBody>
  );
}

function NeedLogin() {
  return (
    <>
      <PanelBody>
        <h1 className="h2">Нужно войти</h1>
        <p className="hint-text">Сессия закончилась. Войдите в аккаунт снова, и страница откроется.</p>
      </PanelBody>
      <PanelFoot>
        <button type="button" className="btn primary block" onClick={() => useAccountDialog.getState().openAuth('login')}>
          Войти снова
        </button>
      </PanelFoot>
    </>
  );
}

function Missing({ error, loading, onRetry }: { error: string; loading: boolean; onRetry: () => void }) {
  if (error === 'session_expired') return <NeedLogin />;
  const gone = error === 'not_found' || error === 'invalid_params';
  return (
    <>
      <PanelBody>
        <h1 className="h2">{gone ? 'Игрока нет' : 'Не получилось'}</h1>
        <div className="notice" role="alert">
          <AlertIcon />
          <div>
            <b>{gone ? 'Такой страницы нет' : 'Страница не загрузилась'}</b>
            <p>{gone ? 'Ссылка неполная, или игрок удалил аккаунт.' : 'Проверьте интернет и нажмите «Повторить».'}</p>
          </div>
        </div>
      </PanelBody>
      <PanelFoot status={loading ? 'Загружаем профиль игрока…' : null}>
        {gone ? (
          <Link className="btn primary block" href="/friends">
            К друзьям
          </Link>
        ) : (
          <button type="button" className="btn primary block" disabled={loading} aria-busy={loading} onClick={onRetry}>
            Повторить
          </button>
        )}
      </PanelFoot>
    </>
  );
}
