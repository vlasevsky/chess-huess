'use client';

import type { Color } from '@chess/contract';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { syncProfile } from '@/features/profile/sync';
import { api, ApiRequestError } from './api';

const OPTIONS: { value: Color | 'random'; label: string }[] = [
  { value: 'w', label: 'Белыми' },
  { value: 'random', label: 'Случайно' },
  { value: 'b', label: 'Чёрными' },
];

/** Настройка онлайн-партии: цвет → создать → экран ожидания с ссылкой. */
export function CreateGame() {
  const router = useRouter();
  const [color, setColor] = useState<Color | 'random'>('random');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await syncProfile();
      const game = await api.createOnline(color);
      router.push(`/play/${game.id}`);
    } catch (e) {
      setError(e instanceof ApiRequestError && e.code !== 'network' ? e.message : 'Сервер недоступен. Попробуйте ещё раз.');
      setBusy(false);
    }
  };

  return (
    <div className="play-card" role="form" aria-label="Игра с другом">
      <h2>Игра с другом</h2>
      <p>Создайте партию и отправьте другу ссылку. Часов пока нет.</p>
      <fieldset className="play-colors">
        <legend>Играть</legend>
        {OPTIONS.map((o) => (
          <label key={o.value}>
            <input type="radio" name="color" value={o.value} checked={color === o.value} onChange={() => setColor(o.value)} />
            {o.label}
          </label>
        ))}
      </fieldset>
      {error && (
        <p className="play-error" role="alert">
          {error}
        </p>
      )}
      <div className="play-actions">
        <button type="button" className="btn primary" disabled={busy} onClick={() => void submit()}>
          {busy ? 'Создаём…' : 'Создать ссылку'}
        </button>
        <Link className="btn" href="/">
          Назад
        </Link>
      </div>
    </div>
  );
}
