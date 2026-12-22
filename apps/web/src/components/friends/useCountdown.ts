import type { ISODate } from '@chess/contract';
import { useEffect, useState } from 'react';
import { serverNow } from '@/features/online/clock';

/** Сколько осталось до `until` по часам сервера: «4:32». */
export function useCountdown(until: ISODate): string {
  const left = () => Math.max(0, Date.parse(until) - serverNow());
  const [ms, setMs] = useState(left);
  useEffect(() => {
    const id = window.setInterval(() => setMs(left()), 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- left зависит только от until
  }, [until]);
  // Целые секунды: десятые, как на шахматных часах, здесь только отвлекают.
  const sec = Math.floor(ms / 1000);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}
