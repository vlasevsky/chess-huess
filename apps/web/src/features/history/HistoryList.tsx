'use client';

import type { PlayerStats, ScoreLine } from '@chess/contract';
import { useEffect, useId, useRef } from 'react';
import { AlertIcon } from '@/components/ui/icons';
import { StateArt } from '@/components/ui/StateArt';
import { outcomeOf, reviewable, type HistoryFilter } from './entries';
import type { HistoryEntry } from './historyStore';
import type { History } from './useHistory';

/** Счёт, фильтры и список партий: одни и те же в своём профиле и в чужом. */

export function StatsTable({ stats, failed }: { stats: PlayerStats | null; failed: boolean }) {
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

export function Filters({ value, onChange }: { value: HistoryFilter; onChange: (f: HistoryFilter) => void }) {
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

export type PagedHistory = Pick<History, 'entries' | 'status' | 'hasMore' | 'more' | 'loadMore' | 'retry'>;

/** Законченных партий нет совсем: не загрузка, не ошибка и не фильтр. */
export function noGames({ entries, status, hasMore }: PagedHistory, filter: HistoryFilter): boolean {
  return status === 'ready' && entries.length === 0 && !hasMore && filter.mode === 'all' && filter.result === 'all';
}

export function GameList({
  history,
  filter,
  onOpen,
  own = false,
  emptyHint = 'Сыграйте с ИИ или с другом: законченная партия сама появится здесь.',
}: {
  history: PagedHistory;
  filter: HistoryFilter;
  onOpen: (e: HistoryEntry) => void;
  /** Своя история: у пустой есть рисунок, а у экрана — «Сыграть». */
  own?: boolean;
  emptyHint?: string;
}) {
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
        <div className={`empty-card${own && !filtered ? ' with-art hist-empty' : ''}`} role="status">
          {own && noGames(history, filter) && <StateArt name="history" />}
          <b>{filtered ? 'Таких партий нет' : 'Сыгранных партий пока нет'}</b>
          <p>
            {filtered
              ? 'Выберите другой режим или итог.'
              : emptyHint}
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

export function ListSkeleton() {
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
