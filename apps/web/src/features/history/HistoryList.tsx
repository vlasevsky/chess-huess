'use client';

import type { PlayerStats, ScoreLine } from '@chess/contract';
import { useEffect, useId, useRef, type MouseEvent, type ReactNode } from 'react';
import { AiAvatar, Avatar } from '@/components/profile/Avatar';
import { AlertIcon } from '@/components/ui/icons';
import { StateArt } from '@/components/ui/StateArt';
import { SHORT_GAME } from '@/features/review/accuracy';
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
  onReset,
  own = false,
  emptyAction,
  emptyHint = 'Сыграйте с ИИ или с другом: законченная партия сама появится здесь.',
}: {
  history: PagedHistory;
  filter: HistoryFilter;
  onOpen: (e: HistoryEntry) => void;
  /** Снять фильтры. */
  onReset: () => void;
  /** Своя история: у пустой есть рисунок, а у экрана — «Сыграть». */
  own?: boolean;
  /** Что сделать, пока партий нет. */
  emptyAction?: ReactNode;
  emptyHint?: string;
}) {
  const { entries, status, hasMore, more, loadMore, retry } = history;
  const filtered = filter.mode !== 'all' || filter.result !== 'all';
  const reset = (e: MouseEvent<HTMLButtonElement>) => {
    // Кнопка сейчас исчезнет: с клавиатуры продолжаем с фильтров.
    e.currentTarget.closest('.group')?.querySelector<HTMLElement>('input[type=radio]')?.focus({ preventScroll: true });
    onReset();
  };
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
              ? 'Снимите фильтры или выберите другой режим и итог.'
              : emptyHint}
          </p>
          {filtered ? (
            <button type="button" className="btn" onClick={reset}>
              Сбросить фильтры
            </button>
          ) : (
            emptyAction
          )}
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

/** `full` — со временем и у партий прошлых дней. */
const dateOf = (iso: string, full = false) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const time = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return full ? `сегодня, ${time}` : time;
  const thisYear = d.getFullYear() === now.getFullYear();
  const day = d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', ...(thisYear ? {} : { year: 'numeric' }) });
  return full ? `${day}, ${time}` : day;
};
/** Дата старой записи может не прочитаться: тогда без неё, а не с пустым местом. */
const metaLine = (...parts: string[]) => parts.filter(Boolean).join(' · ');

/** Метка строки, из которой открыли разбор: по возвращении фокус встаёт на неё. */
const rowId = (e: HistoryEntry) => `game-${e.id}`;

/** Последняя партия — над счётом и фильтрами (CHE-293): соперник, итог, дата и разбор или причина, почему его нет. */
export function LastGame({ entry: e, onOpen }: { entry: HistoryEntry | undefined; onOpen: (e: HistoryEntry) => void }) {
  const opp = e && (e.me === 'w' ? e.black : e.white);
  return (
    <section className="group" aria-labelledby="last-game-title">
      <h2 className="label" id="last-game-title">
        Последняя партия
      </h2>
      {!e || !opp ? (
        <div className="hist-last hist-skel" role="status" aria-label="Загружаем последнюю партию">
          <span className="skel hist-last-face" aria-hidden />
          <span className="hist-main" aria-hidden>
            <span className="skel" />
            <span className="skel" />
          </span>
        </div>
      ) : (
        <div className="hist-last" data-testid="last-game">
          {typeof opp.avatar === 'object' ? <AiAvatar level={opp.avatar.aiLevel} size={48} /> : <Avatar id={opp.avatar} size={48} />}
          <div className="hist-main">
            <b>
              {e.mode === 'ai' ? 'ИИ · ' : ''}
              {opp.name}
            </b>
            <small>{e.meta}</small>
            <small>{dateOf(e.playedAt, true)}</small>
          </div>
          <span className={`hist-res ${outcomeOf(e)}`}>{OUTCOMES[outcomeOf(e)]}</span>
          {reviewable(e) ? (
            <button type="button" className="btn" id="last-game-review" onClick={() => onOpen(e)}>
              Разобрать партию
            </button>
          ) : (
            <p className="hist-last-why">{SHORT_GAME}</p>
          )}
        </div>
      )}
    </section>
  );
}

function GameRow({ entry: e, onOpen }: { entry: HistoryEntry; onOpen: (e: HistoryEntry) => void }) {
  const outcome = outcomeOf(e);
  const opp = e.me === 'w' ? e.black : e.white;
  const canOpen = reviewable(e);
  return (
    <button type="button" id={rowId(e)} className="hist-item" disabled={!canOpen} onClick={() => onOpen(e)}>
      <span className={`hist-res ${outcome}`}>{OUTCOMES[outcome]}</span>
      <span className="hist-main">
        <b>
          {e.mode === 'ai' ? 'ИИ · ' : ''}
          {opp.name}
        </b>
        <small>{metaLine(e.meta, dateOf(e.playedAt))}</small>
        {e.opening && <small>{e.opening}</small>}
        {!canOpen && <small className="hist-why">{SHORT_GAME}</small>}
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
