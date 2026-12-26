'use client';

import Link from 'next/link';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { GameBoard } from '@/components/board/GameBoard';
import { useBoardStore } from '@/components/board/game/boardStore';
import { AppShell, PanelBody, PanelFoot } from '@/components/layout/AppShell';
import { useIsClient } from '@/components/profile/GuestBadge';
import { PlayerCard } from '@/components/profile/PlayerCard';
import { ProfileTabs } from '@/components/profile/ProfileTabs';
import { AlertIcon } from '@/components/ui/icons';
import { useAccountDialog } from '@/features/account/accountDialog';
import { useSession } from '@/features/account/useSession';
import { NO_FILTER, withMoves, type HistoryFilter } from './entries';
import { Filters, GameList, LastGame, ListSkeleton, noGames, StatsTable } from './HistoryList';
import { gamesText, HistoryMenu } from './HistoryMenu';
import { HistoryReview } from './HistoryReview';
import type { HistoryEntry } from './historyStore';
import { useHistory, type History } from './useHistory';

/** Страница игрока: кто он, счёт онлайн и против ИИ, история партий. Клик по партии открывает разбор. */
export function ProfileScreen() {
  const [filter, setFilter] = useState<HistoryFilter>(NO_FILTER);
  const [selected, setSelected] = useState<HistoryEntry | null>(null);
  const history = useHistory(filter);
  const session = useSession();
  const client = useIsClient();
  /** Где были прокрутка и фокус, когда открыли разбор: «назад» возвращает туда же. */
  const place = useRef<{ tops: number[]; focus: string | undefined } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (selected) return;
    const board = useBoardStore.getState();
    board.setOnSquare(null);
    board.loadMoves([]);
  }, [selected]);

  useLayoutEffect(() => {
    if (selected) {
      document.documentElement.scrollTop = 0;
      return;
    }
    const was = place.current;
    if (!was) return;
    scrollers(listRef.current).forEach((el, i) => (el.scrollTop = was.tops[i] ?? 0));
    if (was.focus) document.getElementById(was.focus)?.focus({ preventScroll: true });
  }, [selected]);

  // Разбор — отдельная запись в истории браузера: «Назад» телефона и браузера ведёт к списку, а не прочь со страницы.
  useEffect(() => {
    const onPop = () => setSelected(null);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  if (selected) return <HistoryReview entry={selected} onBack={() => window.history.back()} />;

  const open = (e: HistoryEntry) => {
    place.current = { tops: scrollers(listRef.current).map((el) => el.scrollTop), focus: document.activeElement?.id };
    window.history.pushState(null, '');
    setSelected(withMoves(e));
  };
  const last = client ? history.last : undefined;
  const guest = client && session.status !== 'account';

  return (
    <AppShell
      boardRole="decor"
      board={<GameBoard orientation="w" />}
      panelLabel="История и статистика"
      panel={
        <>
          <PanelBody>
            <ProfileTabs current="games" />
            <PlayerCard />
            {(last || !client || (last === undefined && history.status === 'loading')) && <LastGame entry={last ?? undefined} onOpen={open} />}
            <StatsTable stats={client ? history.stats : null} failed={history.status === 'error'} />
            {guest && <GuestHint expired={session.status === 'expired'} />}
            <div className="group" ref={listRef}>
              <div className="hist-head">
                <h2 className="label">Партии</h2>
                {client && <HistoryMenu history={history} account={session.status === 'account' ? session.profile.id : null} />}
              </div>
              {/* Партий нет совсем — выбирать не из чего. */}
              {!(client && noGames(history, filter)) && <Filters value={filter} onChange={setFilter} />}
              <TransferNotice history={history} />
              {client ? (
                <GameList
                  history={history}
                  filter={filter}
                  onOpen={open}
                  onReset={() => setFilter(NO_FILTER)}
                  own
                  emptyAction={
                    <Link className="btn" href="/ai">
                      Сыграть с ИИ
                    </Link>
                  }
                />
              ) : (
                <ListSkeleton />
              )}
            </div>
          </PanelBody>
          <PanelFoot>
            <Link className="btn primary block" href="/">
              {client && noGames(history, filter) ? 'Сыграть' : 'Играть'}
            </Link>
          </PanelFoot>
        </>
      }
    />
  );
}

/** Что может прокручиваться: на компьютере — тело панели, на телефоне боком — панель, стоя — страница. */
function scrollers(el: HTMLElement | null): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (let e = el; e; e = e.parentElement) out.push(e);
  return out;
}

function GuestHint({ expired }: { expired: boolean }) {
  return (
    <div className="acc-card">
      <div>
        <b>{expired ? 'Сессия закончилась' : 'История только в этом браузере'}</b>
        <p>
          {expired
            ? 'Войдите снова, чтобы увидеть партии аккаунта.'
            : 'Создайте аккаунт, и она будет на всех устройствах.'}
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
          <AlertIcon size={18} /> Ждёт отправки в аккаунт: {gamesText(pending)}. Отправим сами, когда сервер ответит.
        </>
      )}
    </p>
  );
}
