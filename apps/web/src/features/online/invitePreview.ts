import type { AuthTokens, InvitePreview } from '@chess/contract';
import { timeControlLabel } from '@chess/contract';
import { unstable_cache } from 'next/cache';

/** Превью ссылки-приглашения для мессенджеров (CHE-241). Работает на сервере Next, не в браузере. */

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080/api/v1').replace(/\/$/, '');
/** Мессенджер ждёт недолго: лучше общий текст, чем никакого превью. */
const TIMEOUT_MS = 2500;
/** Один гостевой вход на 10 минут: токен живёт 15 (контракт §3), в кэше он всегда ещё действует. */
const TOKEN_WINDOW_MS = 600_000;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(API_URL + path, { ...init, cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`${path.split('?')[0]}: ${res.status}`);
  return (await res.json()) as T;
}

/**
 * Приглашение отдают любому вошедшему, в том числе гостю (контракт §3, «Превью»), а у робота мессенджера
 * токена нет. Поэтому сервер веба входит гостем сам; `window` в ключе меняет токен раньше, чем он истечёт.
 */
const guestToken = (window: number) =>
  unstable_cache(
    async () => (await request<AuthTokens>('/auth/guest', { method: 'POST' })).accessToken,
    ['invite-preview-guest', API_URL, String(window)],
    { revalidate: 900 },
  )();

/** Приглашение, которое ещё ждёт соперника. Ошибка, неверный код, занятая партия — `null`. */
export async function fetchInvite(gameId: string, code: string): Promise<InvitePreview | null> {
  try {
    const token = await guestToken(Math.floor(Date.now() / TOKEN_WINDOW_MS));
    const invite = await request<InvitePreview>(
      `/games/${encodeURIComponent(gameId)}/invite?code=${encodeURIComponent(code)}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    return invite.status === 'waiting' ? invite : null;
  } catch {
    return null;
  }
}

export function inviteTexts(invite: InvitePreview | null): { title: string; description: string } {
  const join = 'Tap to join — no sign-up needed.';
  if (!invite) return { title: "You're invited to a game of chess!", description: join };
  const control = invite.timeControl ? timeControlLabel(invite.timeControl) : 'No time limit';
  const color = invite.creatorColor === 'w' ? 'Black' : 'White';
  return {
    title: `${invite.creator.displayName} challenges you to a game of chess!`,
    description: `${control} · You play ${color} · ${join}`,
  };
}
