import type { Game, ListGamesQuery, Page, PlayerStats, UUID } from '@chess/contract';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useSession } from '@/features/account/useSession';
import { api } from '@/features/online/api';
import { addToStats, EMPTY_STATS, fromGame, matches, mergeEntries, type HistoryFilter } from './entries';
import {
  getHistorySnapshot,
  getServerHistorySnapshot,
  readHistory,
  subscribeHistory,
  updateHistory,
  type HistoryEntry,
} from './historyStore';
import { isPending, useTransfer } from './transfer';

interface Loaded {
  /** Для кого и с каким фильтром загружено: чужой ответ не показываем. */
  key: string;
  items: HistoryEntry[];
  cursor: string | null;
}

export interface History {
  /** Чьи партии: гостя (из браузера) или аккаунта (с сервера). */
  source: 'browser' | 'account';
  entries: HistoryEntry[];
  /** null — счёт ещё не загружен. */
  stats: PlayerStats | null;
  status: 'loading' | 'ready' | 'error';
  hasMore: boolean;
  /** Следующая страница: грузится или не загрузилась. */
  more: 'idle' | 'loading' | 'error';
  loadMore: () => void;
  retry: () => void;
  /** Партии с ИИ, которых ещё нет на сервере. */
  pending: number;
  transfer: 'idle' | 'running' | 'waiting';
}

const NONE: ReadonlySet<string> = new Set();

/** Откуда брать партии и счёт: свои или другого игрока. */
interface Source {
  list: (query: ListGamesQuery) => Promise<Page<Game>>;
  stats: () => Promise<PlayerStats>;
  /** Свои: в браузере могут лежать копии этих партий. */
  own: boolean;
}
const OWN: Source = { list: api.listGames, stats: api.stats, own: true };

const queryOf = (f: HistoryFilter) => ({
  mode: f.mode === 'all' ? undefined : f.mode,
  result: f.result === 'all' ? undefined : f.result,
});

/** История и счёт игрока. */
export function useHistory(filter: HistoryFilter): History {
  const session = useSession();
  const account = session.status === 'account' ? session.profile.id : null;
  const local = useSyncExternalStore(subscribeHistory, getHistorySnapshot, getServerHistorySnapshot);
  const transfer = useTransfer((s) => s.status);
  const server = useServerHistory(account, filter, OWN, transfer === 'running');

  return useMemo(() => {
    if (!account) {
      const mine = local.filter((e) => e.owner === undefined);
      return {
        source: 'browser',
        entries: mine.filter((e) => matches(e, filter)),
        stats: addToStats(EMPTY_STATS, mine),
        status: 'ready',
        hasMore: false,
        more: 'idle',
        loadMore: () => {},
        retry: () => {},
        pending: 0,
        transfer: 'idle',
      };
    }
    const mine = local.filter(
      (e) => e.mode === 'ai' && (e.owner === undefined || e.owner === account) && !server.sent.has(e.id),
    );
    const unsent = mine.filter((e) => isPending(e, account));
    return {
      source: 'account',
      entries: mergeEntries(server.items, mine.filter((e) => matches(e, filter)), server.hasMore),
      // Отклонённые партии в счёт не идут: сервер их не признал.
      stats: server.stats && addToStats(server.stats, mine.filter((e) => !e.rejected)),
      status: server.status,
      hasMore: server.hasMore,
      more: server.more,
      loadMore: server.loadMore,
      retry: server.retry,
      pending: unsent.length,
      transfer,
    };
  }, [account, local, filter, server, transfer]);
}

/** История другого игрока; `null` — ещё неизвестно, показывает ли он её. */
export function usePlayerHistory(playerId: UUID | null, stats: PlayerStats | null, filter: HistoryFilter) {
  const source = useMemo<Source>(
    () => ({
      list: (query) => api.playerGames(playerId ?? '', query),
      stats: () => Promise.resolve(stats ?? EMPTY_STATS),
      own: false,
    }),
    [playerId, stats],
  );
  const { items, ...rest } = useServerHistory(playerId, filter, source, false);
  return { ...rest, entries: items };
}

function useServerHistory(account: UUID | null, filter: HistoryFilter, source: Source, transferring: boolean) {
  const key = `${account}|${filter.mode}|${filter.result}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [stats, setStats] = useState<{ account: UUID; value: PlayerStats; sent: ReadonlySet<string> } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [more, setMore] = useState<'idle' | 'loading' | 'error'>('idle');
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(key);

  // Первая страница и счёт; заново — после переноса партий.
  useEffect(() => {
    latest.current = key;
    if (!account || transferring) return;
    let stale = false;
    const sent = new Set(source.own ? readHistory().filter((e) => e.sent && e.owner === account).map((e) => e.id) : []);
    Promise.all([source.list(queryOf(filter)), source.stats()]).then(
      ([page, value]) => {
        if (stale) return;
        setLoaded({ key, items: page.items.map((g) => fromGame(g, account)), cursor: page.nextCursor });
        setStats({ account, value, sent });
        setFailed(null);
        setMore('idle');
        // Эти партии пришли с сервера: их копии в браузере больше не нужны.
        if (sent.size > 0) updateHistory((list) => list.filter((e) => !sent.has(e.id)));
      },
      (e: unknown) => {
        if (stale) return;
        console.warn('История не загружена', e);
        setFailed(key);
      },
    );
    return () => {
      stale = true;
    };
  }, [account, filter, key, source, transferring, attempt]);

  const current = loaded?.key === key ? loaded : null;
  const cursor = current?.cursor ?? null;

  const loadMore = useCallback(() => {
    if (!account || !cursor) return;
    setMore('loading');
    source.list({ ...queryOf(filter), cursor }).then(
      (page) => {
        if (latest.current !== key) return;
        setLoaded((l) => {
          // Пока летел ответ, список могли загрузить заново.
          if (l?.key !== key || l.cursor !== cursor) return l;
          return { key, items: [...l.items, ...page.items.map((g) => fromGame(g, account))], cursor: page.nextCursor };
        });
        setMore('idle');
      },
      (e: unknown) => {
        if (latest.current !== key) return;
        console.warn('Страница истории не загружена', e);
        setMore('error');
      },
    );
  }, [account, cursor, filter, key, source]);

  const retry = useCallback(() => {
    setFailed(null);
    setAttempt((n) => n + 1);
  }, []);

  return useMemo(
    () => ({
      items: current?.items ?? [],
      stats: stats && stats.account === account ? stats.value : null,
      sent: stats && stats.account === account ? stats.sent : NONE,
      status: current ? ('ready' as const) : failed === key ? ('error' as const) : ('loading' as const),
      hasMore: cursor !== null,
      more,
      loadMore,
      retry,
    }),
    [account, current, cursor, failed, key, loadMore, more, retry, stats],
  );
}
