import type { AuthTokens, InvitePreview } from '@chess/contract';
import { timeControlLabel } from '@chess/contract';
import { unstable_cache } from 'next/cache';

/** Превью ссылки-приглашения для мессенджеров (CHE-241). Работает на сервере Next, не в браузере. */

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080/api/v1').replace(/\/$/, '');
/** Общий срок на вход и приглашение. Страница ждёт превью (`htmlLimitedBots`), поэтому лучше общий текст, чем задержка. */
const TIMEOUT_MS = 2500;
/** Один гостевой вход на 10 минут: токен живёт 15 (контракт §3), в кэше он всегда ещё действует. */
const TOKEN_WINDOW_MS = 600_000;

async function request<T>(path: string, signal: AbortSignal, init?: RequestInit): Promise<T> {
  const res = await fetch(API_URL + path, { ...init, cache: 'no-store', signal });
  if (!res.ok) throw new Error(`${path.split('?')[0]}: ${res.status}`);
  return (await res.json()) as T;
}

/**
 * Приглашение отдают любому вошедшему, в том числе гостю (контракт §3, «Превью»), а у робота мессенджера
 * токена нет. Поэтому сервер веба входит гостем сам; `window` в ключе меняет токен раньше, чем он истечёт.
 */
const guestToken = (window: number, signal: AbortSignal) =>
  unstable_cache(
    async () => (await request<AuthTokens>('/auth/guest', signal, { method: 'POST' })).accessToken,
    ['invite-preview-guest', API_URL, String(window)],
    { revalidate: 900 },
  )();

/** Приглашение, которое ещё ждёт соперника. Ошибка, неверный код, занятая партия — `null`. */
export async function fetchInvite(gameId: string, code: string): Promise<InvitePreview | null> {
  try {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const token = await guestToken(Math.floor(Date.now() / TOKEN_WINDOW_MS), signal);
    const invite = await request<InvitePreview>(
      `/games/${encodeURIComponent(gameId)}/invite?code=${encodeURIComponent(code)}`,
      signal,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    return invite.status === 'waiting' ? invite : null;
  } catch {
    return null;
  }
}

/** Заголовок и описание ссылки: ник, контроль, цвет приглашённого (тексты — CHE-241). */
export function inviteTexts(invite: InvitePreview | null): { title: string; description: string } {
  if (!invite) return { title: 'Вас приглашают сыграть в шахматы', description: 'Откройте ссылку, чтобы посмотреть приглашение.' };
  const control = invite.timeControl ? timeControlLabel(invite.timeControl) : 'Без лимита';
  const color = invite.creatorColor === 'w' ? 'чёрными' : 'белыми';
  return {
    title: `${invite.creator.displayName || 'Соперник'} приглашает вас сыграть в шахматы`,
    description: `${control} · Вы играете ${color} · Принять вызов`,
  };
}
