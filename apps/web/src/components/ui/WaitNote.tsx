'use client';

import { useEffect, useState } from 'react';

/** Быстрый ответ строкой не мигает; дольше `WAIT_SLOW_MS` — признаём, что связь медленная (CHE-266). */
export const WAIT_SHOW_MS = 600;
export const WAIT_SLOW_MS = 6_000;

/** Как давно идёт ожидание. Новое ожидание начинается с начала. */
export function useWaitStage(active: boolean): 'idle' | 'wait' | 'slow' {
  const [stage, setStage] = useState<'idle' | 'wait' | 'slow'>('idle');
  useEffect(() => {
    if (!active) return;
    const show = setTimeout(() => setStage('wait'), WAIT_SHOW_MS);
    const slow = setTimeout(() => setStage('slow'), WAIT_SLOW_MS);
    return () => {
      clearTimeout(show);
      clearTimeout(slow);
      setStage('idle');
    };
  }, [active]);
  return active ? stage : 'idle';
}

/**
 * Что сейчас делаем: «Создаём ссылку…», потом «Связь медленная…». Стоит над кнопкой у нижнего края, поэтому кнопка
 * не прыгает. Блок на месте всегда: скринридер читает изменения только в уже стоящем.
 */
export function WaitNote({ text, slow = 'Связь медленная, ждём ответа сервера.' }: { text: string | null; slow?: string }) {
  const stage = useWaitStage(text !== null);
  return (
    <p className="wait-note" role="status" data-testid="wait-note">
      {stage !== 'idle' && text}
      {stage === 'slow' && <small>{slow}</small>}
    </p>
  );
}
