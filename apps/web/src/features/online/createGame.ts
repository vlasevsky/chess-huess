import type { Color, TimeControl } from '@chess/contract';
import { accountError } from '@/features/account/errors';
import { syncProfile } from '@/features/profile/sync';
import { api } from './api';

/**
 * Создать онлайн-партию по ссылке: профиль на сервер, затем `POST /games`. Ошибка — текст для плашки.
 * Повторное нажатие до ответа отсекает `useCreateLink`.
 */
export async function createOnlineGame(
  color: Color | 'random',
  timeControl: TimeControl | null,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  try {
    await syncProfile();
    const game = await api.createOnline(color, timeControl);
    return { ok: true, id: game.id };
  } catch (e) {
    return { ok: false, error: accountError(e) };
  }
}
