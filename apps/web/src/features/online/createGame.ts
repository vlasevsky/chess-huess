import type { Color, TimeControl } from '@chess/contract';
import { accountError } from '@/features/account/errors';
import { syncProfile } from '@/features/profile/sync';
import { api } from './api';

type Created = { ok: true; id: string } | { ok: false; error: string };

/** Партия, которую сервер ещё создаёт. */
let flying: { terms: string; result: Promise<Created> } | null = null;

/**
 * Создать онлайн-партию по ссылке: профиль на сервер, затем `POST /games`. Ошибка — текст для плашки.
 * Пока ответа нет, повтор с теми же настройками ждёт его же, даже с другого экрана: партия будет одна.
 */
export function createOnlineGame(color: Color | 'random', timeControl: TimeControl | null): Promise<Created> {
  const terms = JSON.stringify([color, timeControl]);
  if (flying?.terms === terms) return flying.result;
  const mine = {
    terms,
    result: create(color, timeControl).finally(() => {
      if (flying === mine) flying = null;
    }),
  };
  flying = mine;
  return mine.result;
}

async function create(color: Color | 'random', timeControl: TimeControl | null): Promise<Created> {
  try {
    await syncProfile();
    const game = await api.createOnline(color, timeControl);
    return { ok: true, id: game.id };
  } catch (e) {
    return { ok: false, error: accountError(e) };
  }
}
