import type { Color, TimeControl } from '@chess/contract';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { createOnlineGame } from './createGame';

/**
 * «Создать ссылку» на главной и на `/play` (CHE-266): ожидание, ошибка и переход в лобби. Ушли с экрана, не дождавшись
 * ответа, — никуда не переводим, а созданное приглашение отменяем: игрок о нём не узнает.
 */
export function useCreateLink() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const here = useRef(false);
  const flying = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  const create = async (color: Color | 'random', timeControl: TimeControl | null): Promise<boolean> => {
    if (flying.current) return false;
    flying.current = true;
    setBusy(true);
    setError(null);
    const r = await createOnlineGame(color, timeControl);
    if (!here.current) {
      if (r.ok) void api.abort(r.id).catch(() => {});
      return false;
    }
    if (r.ok) {
      // Кнопка остаётся занятой до самого перехода: второй ссылки не будет.
      router.push(`/play/${r.id}`);
      return true;
    }
    flying.current = false;
    setError(r.error);
    setBusy(false);
    return false;
  };

  return { busy, error, create, clearError: () => setError(null) };
}
