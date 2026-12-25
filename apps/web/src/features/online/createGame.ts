import type { Color, TimeControl } from '@chess/contract';
import { accountError } from '@/features/account/errors';
import { syncProfile } from '@/features/profile/sync';
import { api } from './api';

type Created = { ok: true; id: string } | { ok: false; error: string };

/** Партия, которую сервер ещё создаёт. */
let flying: { terms: string; waiting: (() => boolean)[]; result: Promise<Created> } | null = null;

/**
 * Создать онлайн-партию по ссылке: профиль на сервер, затем `POST /games`. Ошибка — текст для плашки.
 * Пока ответа нет, повтор с теми же настройками ждёт его же, даже с другого экрана: партия будет одна.
 * `wanted` — ждёт ли ещё игрок. Ответ, которого никто не ждёт, отменяет приглашение: иначе осталась бы
 * лишняя партия (CHE-266).
 */
export function createOnlineGame(color: Color | 'random', timeControl: TimeControl | null, wanted: () => boolean): Promise<Created> {
  const terms = JSON.stringify([color, timeControl]);
  if (flying?.terms === terms) {
    flying.waiting.push(wanted);
    return flying.result;
  }
  const waiting = [wanted];
  const mine = {
    terms,
    waiting,
    result: create(color, timeControl).then((r) => {
      if (flying === mine) flying = null;
      if (r.ok && !waiting.some((w) => w())) void api.abort(r.id).catch(() => {});
      return r;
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
