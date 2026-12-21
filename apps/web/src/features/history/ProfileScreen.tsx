'use client';

import type { PlayerStats, ScoreLine } from '@chess/contract';
import Link from 'next/link';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { GameBoard } from '@/components/board/GameBoard';
import { useBoardStore } from '@/components/board/game/boardStore';
import { AppShell, PanelBody, PanelFoot } from '@/components/layout/AppShell';
import { Avatar } from '@/components/profile/Avatar';
import { useIsClient } from '@/components/profile/GuestBadge';
import { AlertIcon } from '@/components/ui/icons';
import { useAccountDialog } from '@/features/account/accountDialog';
import { useSession } from '@/features/account/useSession';
import { useProfile } from '@/features/profile/profileStore';
import { NO_FILTER, outcomeOf, reviewable, withMoves, type HistoryFilter } from './entries';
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

function StatsTable({ stats, failed }: { stats: PlayerStats | null; failed: boolean }) {
  const cell = (n: number | undefined) => n ?? (failed ? '—' : <span className="skel" aria-hidden />);
  const row = (label: string, line: ScoreLine | undefined) => (
    <tr>
      <th scope="row">{label}</th>
      <td className="win">{cell(line?.wins)}</td>
      <td className="draw">{cell(line?.draws)}</td>
      <td className="loss">{cell(line?.losses)}</td>
    </tr>
  );
  return (
    <table className="score" data-testid="stats" aria-busy={!stats && !failed}>
      <caption className="visually-hidden">Счёт</caption>
      <thead>
        <tr>
          <td />
          <th scope="col">Победы</th>
          <th scope="col">Ничьи</th>
          <th scope="col">Поражения</th>
        </tr>
      </thead>
      <tbody>
        {row('Онлайн', stats?.online)}
        {row('Против ИИ', stats?.vsAi)}
      </tbody>
    </table>
  );
}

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

const MODES: { id: HistoryFilter['mode']; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'online', label: 'Онлайн' },
  { id: 'vs_ai', label: 'Против ИИ' },
];
const RESULTS: { id: HistoryFilter['result']; label: string }[] = [
  { id: 'all', label: 'Любой итог' },
  { id: 'win', label: 'Победы' },
  { id: 'draw', label: 'Ничьи' },
  { id: 'loss', label: 'Поражения' },
];

function Filters({ value, onChange }: { value: HistoryFilter; onChange: (f: HistoryFilter) => void }) {
  const mode = useId();
  const result = useId();
  return (
    <>
      <div className="segment" role="radiogroup" aria-label="Режим">
        {MODES.map((m) => (
          <label key={m.id} className={value.mode === m.id ? 'on' : ''}>
            <input type="radio" name={mode} checked={value.mode === m.id} onChange={() => onChange({ ...value, mode: m.id })} />
            {m.label}
          </label>
        ))}
      </div>
      <div className="chips hist-results" role="radiogroup" aria-label="Итог">
        {RESULTS.map((r) => (
          <label key={r.id} className={`chip${value.result === r.id ? ' on' : ''}`}>
            <input
              type="radio"
              name={result}
              checked={value.result === r.id}
              onChange={() => onChange({ ...value, result: r.id })}
            />
            {r.label}
          </label>
        ))}
      </div>
    </>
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

function GameList({ history, filter, onOpen }: { history: History; filter: HistoryFilter; onOpen: (e: HistoryEntry) => void }) {
  const { entries, status, hasMore, more, loadMore, retry } = history;
  const filtered = filter.mode !== 'all' || filter.result !== 'all';
  return (
    <>
      {status === 'error' && (
        <div className="notice" role="alert">
          <AlertIcon />
          <div>
            <b>Не удалось загрузить историю</b>
            <p>Проверьте интернет. Партии на месте.</p>
            <div className="row">
              <button type="button" className="btn" onClick={retry}>
                Повторить
              </button>
            </div>
          </div>
        </div>
      )}
      {entries.length > 0 && (
        <ul className="hist-list" data-testid="history-list">
          {entries.map((e) => (
            <li key={e.id}>
              <GameRow entry={e} onOpen={onOpen} />
            </li>
          ))}
        </ul>
      )}
      {status === 'loading' && <ListSkeleton />}
      {status === 'ready' && entries.length === 0 && !hasMore && (
        <div className="empty-card" role="status">
          <b>{filtered ? 'Таких партий нет' : 'Сыгранных партий пока нет'}</b>
          <p>
            {filtered
              ? 'Выберите другой режим или итог.'
              : 'Сыграйте с ИИ или с другом: законченная партия сама появится здесь.'}
          </p>
        </div>
      )}
      {hasMore && <More state={more} onMore={loadMore} />}
    </>
  );
}

/** Следующая страница: сама, когда долистали, или кнопкой после ошибки. */
function More({ state, onMore }: { state: History['more']; onMore: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || state !== 'idle' || typeof IntersectionObserver === 'undefined') return;
    const seen = new IntersectionObserver((r) => r.some((x) => x.isIntersecting) && onMore(), {
      root: el.closest('.panel-body'),
      rootMargin: '200px',
    });
    seen.observe(el);
    return () => seen.disconnect();
  }, [state, onMore]);
  return (
    <div ref={ref} className="hist-more">
      {state === 'loading' ? (
        <span role="status">
          <span className="spin" aria-hidden /> Загружаем ещё…
        </span>
      ) : (
        <button type="button" className="link-btn" onClick={onMore}>
          {state === 'error' ? 'Не загрузилось. Повторить' : 'Показать ещё'}
        </button>
      )}
    </div>
  );
}

const OUTCOMES = { win: 'Победа', loss: 'Поражение', draw: 'Ничья' } as const;

const dateOf = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const thisYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', ...(thisYear ? {} : { year: 'numeric' }) });
};

function GameRow({ entry: e, onOpen }: { entry: HistoryEntry; onOpen: (e: HistoryEntry) => void }) {
  const outcome = outcomeOf(e);
  const opp = e.me === 'w' ? e.black : e.white;
  const canOpen = reviewable(e);
  return (
    <button type="button" className="hist-item" disabled={!canOpen} onClick={() => onOpen(e)}>
      <span className={`hist-res ${outcome}`}>{OUTCOMES[outcome]}</span>
      <span className="hist-main">
        <b>
          {e.mode === 'ai' ? 'ИИ · ' : ''}
          {opp.name}
        </b>
        <small>
          {e.meta} · {dateOf(e.playedAt)}
        </small>
        {e.opening && <small>{e.opening}</small>}
        {e.rejected && <small>Только в этом браузере: сервер не принял партию</small>}
      </span>
      {canOpen && (
        <span className="hist-go" aria-hidden>
          ›
        </span>
      )}
    </button>
  );
}

function ListSkeleton() {
  return (
    <div className="hist-list" role="status" aria-label="Загружаем партии">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="hist-item hist-skel" aria-hidden>
          <span className="skel" />
          <span className="hist-main">
            <span className="skel" />
            <span className="skel" />
          </span>
        </div>
      ))}
    </div>
  );
}
