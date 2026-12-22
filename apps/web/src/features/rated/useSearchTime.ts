import type { MatchSearch } from '@chess/contract';
import { useEffect, useState } from 'react';
import { serverNow } from '@/features/online/clock';

/** Сколько идёт поиск, мс, по часам сервера. */
export function useSearchTime(search: MatchSearch): number {
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => {
    const id = window.setInterval(() => setNow(serverNow()), 250);
    return () => window.clearInterval(id);
  }, []);
  return Math.max(0, now - Date.parse(search.startedAt));
}

/** `0:12`, `1:05`. */
export function formatElapsed(ms: number): string {
  const sec = Math.floor(ms / 1000);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}
