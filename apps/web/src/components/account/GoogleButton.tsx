'use client';

import { useEffect, useRef, useState } from 'react';
import { renderGoogleButton } from '@/features/account/google';

/** Официальная кнопка Google: её вид задаёт Google. Пока грузится — место занято, вёрстка не прыгает. */
export function GoogleButton({ onToken }: { onToken: (idToken: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const handler = useRef(onToken);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');

  useEffect(() => {
    handler.current = onToken;
  });

  useEffect(() => {
    let alive = true;
    renderGoogleButton(ref.current!, (t) => handler.current(t)).then(
      () => alive && setState('ready'),
      () => alive && setState('failed'),
    );
    return () => {
      alive = false;
    };
  }, []);

  if (state === 'failed') return <p className="hint-text">Кнопка Google не загрузилась. Проверьте интернет или блокировщик рекламы.</p>;
  return (
    <div className="google-slot" aria-busy={state === 'loading'}>
      <div ref={ref} className="google-btn" />
      {state === 'loading' && <span className="google-wait">Загружаем вход через Google…</span>}
    </div>
  );
}
