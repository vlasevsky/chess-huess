'use client';

import { timeControlLabel, type MatchSearch } from '@chess/contract';
import { useEffect, useRef } from 'react';
import { PanelBody, PanelFoot } from '@/components/layout/AppShell';
import { StateArt, useOfflineArt } from '@/components/ui/StateArt';
import { WaitNote } from '@/components/ui/WaitNote';
import { useSession } from '@/features/account/useSession';
import { useRated } from './ratedStore';
import { searchRange } from './rating';
import { formatElapsed, useSearchTime } from './useSearchTime';

/** «Идёт поиск» на главной вместо настроек (docs/design/rated.md). */
export function SearchPanel({ search }: { search: MatchSearch }) {
  const elapsed = useSearchTime(search);
  const { profile } = useSession();
  const offline = useRated((s) => s.offline);
  const rule = useRated((s) => s.searchWindow);
  const busy = useRated((s) => s.busy);
  const cancelling = useRated((s) => s.busy && s.cancelWanted);
  const error = useRated((s) => s.error);
  useOfflineArt(!offline);
  // Вкладка могла быть открыта давно, а обрыв связи бывает и от перезапуска сервера с новыми числами.
  useEffect(() => {
    if (!offline) void useRated.getState().loadConfig();
  }, [offline]);
  // Кнопка, с которой начали поиск, исчезла: фокус переходит на заголовок, клавиатура не теряется.
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (document.activeElement === document.body) title.current?.focus({ preventScroll: true });
  }, []);
  return (
    <>
      <PanelBody>
        <div>
          <h1 className="h2" ref={title} tabIndex={-1}>
            Поиск соперника
          </h1>
          <p className="lede search-mode">Рейтинговая игра · {timeControlLabel(search.timeControl)}</p>
        </div>
        <div className="search-card" data-testid="search">
          <StateArt name={offline ? 'offline' : 'waiting'} />
          {profile && (
            <p className="search-rating">
              <span className="visually-hidden">Ваш рейтинг: </span>
              {profile.rating}
            </p>
          )}
          <p className="search-range">
            {offline
              ? 'Соединение потеряно, переподключаемся…'
              : profile && rule
                ? <>Ищем соперника <b>{searchRange(profile.rating, elapsed, rule)}</b></>
                : 'Ищем соперника вашего уровня'}
          </p>
          <p className="hint-text">Если никого нет, сыграете с ИИ-игроком клуба.</p>
        </div>
        <span className="visually-hidden" role="status">
          {offline ? 'Соединение потеряно, переподключаемся' : 'Идёт поиск соперника'}
        </span>
        {error && (
          <p className="err" role="alert">
            {error}
          </p>
        )}
      </PanelBody>
      <PanelFoot>
        <p className="search-time" data-testid="search-time">
          <Elapsed ms={elapsed} />
        </p>
        <WaitNote text={cancelling ? 'Отменяем поиск…' : null} />
        <button type="button" className="btn block" disabled={busy} aria-busy={cancelling} onClick={() => void useRated.getState().cancel()}>
          Отменить поиск
        </button>
      </PanelFoot>
    </>
  );
}

/** Секунды тикают только для глаз: скринридеру хватает одного «Идёт поиск». */
export function Elapsed({ ms }: { ms: number }) {
  return (
    <span className="elapsed" aria-hidden>
      {formatElapsed(ms)}
    </span>
  );
}
