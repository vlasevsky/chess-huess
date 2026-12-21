'use client';

import type { PlayerStats } from '@chess/contract';
import Link from 'next/link';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { GameBoard } from '@/components/board/GameBoard';
import { useBoardStore } from '@/components/board/game/boardStore';
import { AppShell, PanelBody, PanelFoot } from '@/components/layout/AppShell';
import { Avatar } from '@/components/profile/Avatar';
import { useIsClient } from '@/components/profile/GuestBadge';
import { AlertIcon } from '@/components/ui/icons';
import { useAccountDialog } from '@/features/account/accountDialog';
import { useSession } from '@/features/account/useSession';
import { useProfile } from '@/features/profile/profileStore';
import { NO_FILTER, withMoves, type HistoryFilter } from './entries';
import { Filters, GameList, ListSkeleton, StatsTable } from './HistoryList';
import { HistoryReview } from './HistoryReview';
import { clearHistory, type HistoryEntry } from './historyStore';
import { useHistory, type History } from './useHistory';

/** Страница игрока: кто он, счёт онлайн и против ИИ, история партий. Клик по партии открывает разбор. */
export function ProfileScreen() {
  const [filter, setFilter] = useState<HistoryFilter>(NO_FILTER);
  const [selected, setSelected] = useState<HistoryEntry | null>(null);
  const history = useHistory(filter);
  const session = useSession();
  const client = useIsClient();
  /** Где был список, когда открыли разбор: «назад» возвращает туда же. */
  const scrollTop = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);
  const scroller = () => listRef.current?.closest('.panel-body');

  useEffect(() => {
    if (selected) return;
    const board = useBoardStore.getState();
    board.setOnSquare(null);
    board.loadMoves([]);
  }, [selected]);

  useLayoutEffect(() => {
    const el = listRef.current?.closest('.panel-body');
    if (!selected && el) el.scrollTop = scrollTop.current;
  }, [selected]);

  if (selected) return <HistoryReview entry={selected} onBack={() => setSelected(null)} />;

  const open = (e: HistoryEntry) => {
    scrollTop.current = scroller()?.scrollTop ?? 0;
    setSelected(withMoves(e));
  };
  const guest = client && session.status !== 'account';

  return (
    <AppShell
      board={<GameBoard orientation="w" />}
      panelLabel="История и статистика"
      panel={
        <>
          <PanelBody>
            <PlayerCard />
            <StatsTable stats={client ? history.stats : null} failed={history.status === 'error'} />
            {guest && <GuestHint expired={session.status === 'expired'} />}
            <div className="group" ref={listRef}>
              <h2 className="label">Партии</h2>
              <Filters value={filter} onChange={setFilter} />
              <TransferNotice history={history} />
              {client ? <GameList history={history} filter={filter} onOpen={open} /> : <ListSkeleton />}
            </div>
          </PanelBody>
          <PanelFoot>
            {guest && history.stats && total(history.stats) > 0 && (
              <button type="button" className="btn ghost block" onClick={() => clearHistory()}>
                Очистить историю
              </button>
            )}
            <Link className="btn primary block" href="/">
              Играть
            </Link>
          </PanelFoot>
        </>
      }
    />
  );
}

function PlayerCard() {
  const name = useProfile((s) => s.displayName);
  const avatar = useProfile((s) => s.avatar);
  const client = useIsClient();
  const session = useSession();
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
      </div>
    </header>
  );
}

const total = (s: PlayerStats) => [s.online, s.vsAi].reduce((n, l) => n + l.wins + l.draws + l.losses, 0);

function GuestHint({ expired }: { expired: boolean }) {
  return (
    <div className="acc-card">
      <div>
        <b>{expired ? 'Сессия закончилась' : 'История только в этом браузере'}</b>
        <p>
          {expired
            ? 'Войдите снова, чтобы увидеть партии аккаунта.'
            : 'Зарегистрируйтесь, и она будет на всех устройствах.'}
        </p>
      </div>
      <button
        type="button"
        className="btn acc-main"
        onClick={() => useAccountDialog.getState().openAuth(expired ? 'login' : 'register')}
      >
        {expired ? 'Войти снова' : 'Создать аккаунт'}
      </button>
    </div>
  );
}

const plural = new Intl.PluralRules('ru');
const GAMES: Record<string, string> = { one: 'партия', few: 'партии' };
const games = (n: number) => `${n}\u00a0${GAMES[plural.select(n)] ?? 'партий'}`;

function TransferNotice({ history: { pending, transfer } }: { history: History }) {
  if (pending === 0 || transfer === 'idle') return null;
  return (
    <p className="hist-transfer" role="status">
      {transfer === 'running' ? (
        <>
          <span className="spin" aria-hidden /> Переносим партии в аккаунт. Осталось: {pending}
        </>
      ) : (
        <>
          <AlertIcon size={18} /> Ждёт отправки в аккаунт: {games(pending)}. Отправим сами, когда сервер ответит.
        </>
      )}
    </p>
  );
}
