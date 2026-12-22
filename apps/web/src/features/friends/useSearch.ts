import type { PlayerCard } from '@chess/contract';
import { useEffect, useState } from 'react';
import { api } from '@/features/online/api';
import { friendError } from './errors';

/** Пауза после последней буквы: поиск не дёргает сервер на каждую. */
const DEBOUNCE_MS = 300;
const QUERY = /^[A-Za-z0-9_]{3,20}$/;

export interface Search {
  /** `short` — искать ещё рано, `invalid` — такого имени не бывает. */
  status: 'off' | 'short' | 'invalid' | 'loading' | 'ready' | 'error';
  items: PlayerCard[];
  error: string | null;
}

/** Поиск игроков по началу имени для друзей. */
export function useSearch(raw: string): Search {
  const q = raw.trim().replace(/^@/, '');
  const [found, setFound] = useState<{ q: string; items: PlayerCard[]; error: string | null } | null>(null);
  const valid = QUERY.test(q);

  useEffect(() => {
    if (!valid) return;
    let stale = false;
    const id = window.setTimeout(() => {
      api.searchPlayers(q).then(
        (items) => !stale && setFound({ q, items, error: null }),
        (e: unknown) => !stale && setFound({ q, items: [], error: friendError(e) }),
      );
    }, DEBOUNCE_MS);
    return () => {
      stale = true;
      window.clearTimeout(id);
    };
  }, [q, valid]);

  if (!q) return { status: 'off', items: [], error: null };
  if (!valid) return { status: /^[A-Za-z0-9_]*$/.test(q) && q.length < 3 ? 'short' : 'invalid', items: [], error: null };
  // Пока летит следующий ответ, прошлые результаты остаются на месте: список не мигает.
  if (found?.q !== q) return { status: 'loading', items: found && !found.error ? found.items : [], error: null };
  return { status: found.error ? 'error' : 'ready', items: found.items, error: found.error };
}
