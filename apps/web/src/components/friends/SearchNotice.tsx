'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import type { MatchSearch } from '@chess/contract';
import { useOnlineStore } from '@/features/online/onlineStore';
import { useRated } from '@/features/rated/ratedStore';
import { Elapsed } from '@/features/rated/SearchPanel';
import { useSearchTime } from '@/features/rated/useSearchTime';

/** Поиск соперника и найденная партия на любом экране, кроме главной с поиском и самой партии. */
export function SearchNotice() {
  const search = useRated((s) => s.search);
  const gameId = useRated((s) => s.gameId);
  const here = useOnlineStore((s) => s.game?.id ?? null);
  if (search) return <Searching search={search} />;
  if (gameId && gameId !== here) return <Found gameId={gameId} />;
  return null;
}

function Searching({ search }: { search: MatchSearch }) {
  const elapsed = useSearchTime(search);
  const busy = useRated((s) => s.busy);
  const error = useRated((s) => s.error);
  if (usePathname() === '/') return null; // там поиск занимает всю панель
  return (
    <section className="fr-notice" aria-label="Поиск соперника" data-testid="search-notice">
      <div className="fr-notice-main">
        <b>
          Идёт поиск <Elapsed ms={elapsed} />
        </b>
        <p>Рейтинговая игра</p>
      </div>
      <button type="button" className="btn fr-cancel" disabled={busy} onClick={() => void useRated.getState().cancel()}>
        {busy ? 'Отменяем…' : 'Отменить'}
      </button>
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

/** Партию могли отменить или закончить без этой вкладки: пока зовём в неё, сверяемся с сервером. */
const RECHECK_MS = 10_000;

function Found({ gameId }: { gameId: string }) {
  const late = useRated((s) => s.foundLate);
  useEffect(() => {
    const id = window.setInterval(() => void useRated.getState().refresh(), RECHECK_MS);
    return () => window.clearInterval(id);
  }, []);
  return (
    <section className="fr-notice in" aria-label="Рейтинговая партия" data-testid="match-found">
      <div className="fr-notice-main">
        <b>{late ? 'Отмена опоздала' : 'Соперник найден'}</b>
        <p>{late ? 'Соперник уже найден. Можно не играть, рейтинг не изменится.' : 'Рейтинговая партия идёт'}</p>
      </div>
      <Link className="btn fr-yes" href={`/play/${gameId}`}>
        Открыть партию
      </Link>
    </section>
  );
}
