'use client';

import { timeControlLabel, type MatchSearch } from '@chess/contract';
import { useEffect, useRef } from 'react';
import { PanelBody, PanelFoot } from '@/components/layout/AppShell';
import { HourglassIcon } from '@/components/ui/icons';
import { useSession } from '@/features/account/useSession';
import { useRated } from './ratedStore';
import { ratingText } from './rating';
import { formatElapsed, useSearchTime } from './useSearchTime';

/** «Идёт поиск» на главной вместо настроек (docs/design/rated.md). */
export function SearchPanel({ search }: { search: MatchSearch }) {
  const elapsed = useSearchTime(search);
  const session = useSession();
  const offline = useRated((s) => s.offline);
  const busy = useRated((s) => s.busy);
  const error = useRated((s) => s.error);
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
            Рейтинговая игра
          </h1>
          <p className="lede">
            {timeControlLabel(search.timeControl)}
            {session.profile && ` · ваш рейтинг ${ratingText(session.profile)}`}
          </p>
        </div>
        <div className="wait" data-testid="search">
          <span className="glass" aria-hidden>
            <HourglassIcon size={22} />
          </span>
          <div>
            <b>
              Идёт поиск <Elapsed ms={elapsed} />
            </b>
            <p>
              {offline
                ? 'Соединение потеряно, переподключаемся…'
                : 'Ищем соперника с близким рейтингом. Если никого нет, сыграете с ИИ-игроком клуба.'}
            </p>
          </div>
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
        <button type="button" className="btn ghost block" disabled={busy} onClick={() => void useRated.getState().cancel()}>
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
