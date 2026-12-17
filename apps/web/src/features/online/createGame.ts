import type { Color, TimeControl } from '@chess/contract';
import { syncProfile } from '@/features/profile/sync';
import { api, ApiRequestError } from './api';

/** Создать онлайн-партию по ссылке: профиль на сервер, затем `POST /games`. Ошибка — текст для плашки. */
export async function createOnlineGame(
  color: Color | 'random',
  timeControl: TimeControl | null,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  try {
    await syncProfile();
    const game = await api.createOnline(color, timeControl);
    return { ok: true, id: game.id };
  } catch (e) {
    return {
      ok: false,
      error:
        e instanceof ApiRequestError && e.code !== 'network'
          ? e.message
          : 'Сервер недоступен. Проверьте интернет и попробуйте ещё раз.',
    };
  }
}
