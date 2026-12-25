'use client';

import type { Color } from '@chess/contract';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { NewRatedGame } from '@/features/rated/NewRatedGame';
import { RematchChip } from '@/components/game/RematchChip';
import { myColor, useOnlineStore } from './onlineStore';
import { linkRematchSeries } from './seriesStore';

/**
 * Состояние реванша онлайн-партии для меня (контракт §3, «Реванш»; docs/design/review.md,
 * состояния rematch-wait / rematch-offer / rematch-declined).
 * - `none` — реванша нет: партия не закончена (идёт, отменена) или я не участник;
 * - `idle` — можно предложить; `gone` — соперник ушёл со страницы, кнопка неактивна;
 * - `wait` — я предложил, ждём; `offer` — предложил соперник;
 * - `declined` — отказ, в этой партии реванша больше не будет (у обоих).
 */
export type RematchView = 'none' | 'idle' | 'gone' | 'wait' | 'offer' | 'declined';

export function useRematchView(): RematchView {
  return useOnlineStore((s) => {
    const color = myColor(s.game, s.me);
    if (!s.game || !color || s.game.status !== 'finished') return 'none';
    const g = s.game;
    if (g.rematchDeclined) return 'declined';
    if (g.rematchOfferBy === color) return 'wait';
    if (g.rematchOfferBy) return 'offer';
    if (opponentGone(s.presence, s.socket, color)) return 'gone';
    return 'idle';
  });
}

/** Соперник ушёл: нет ни одной его подписки на топик (статус `offline`), а у нас связь есть. */
function opponentGone(
  presence: ReturnType<typeof useOnlineStore.getState>['presence'],
  socket: ReturnType<typeof useOnlineStore.getState>['socket'],
  me: Color,
): boolean {
  return socket === 'online' && presence?.[me === 'w' ? 'b' : 'w'] === 'offline';
}

/**
 * Текст баннера у верхней кромки рамки: «Тихий Филин предлагает реванш», «Соперник отказался
 * от реванша», «Соперник ушёл». null — баннера нет.
 */
export function useRematchBanner(): ReactNode {
  const view = useRematchView();
  const busy = useOnlineStore((s) => s.rematchBusy);
  const declinedBy = useOnlineStore((s) => s.rematchDeclinedBy);
  const presenceGone = useOnlineStore((s) => {
    const color = myColor(s.game, s.me);
    return color !== null && s.game?.status === 'finished' && opponentGone(s.presence, s.socket, color);
  });
  const color = useOnlineStore((s) => myColor(s.game, s.me));
  const oppName = useOnlineStore((s) => {
    const c = myColor(s.game, s.me);
    const info = c === 'w' ? s.game?.black : s.game?.white;
    return info?.displayName || 'Соперник';
  });
  const store = useOnlineStore.getState();
  if (view === 'none') return null;
  if (view === 'declined') {
    // Отказался я сам — баннер не нужен, кнопка просто неактивна.
    if (declinedBy === color) return null;
    return declinedBy ? 'Соперник отказался от реванша' : 'Реванш отклонён';
  }
  if (presenceGone) return 'Соперник ушёл';
  if (view === 'offer') {
    return (
      <>
        <span>
          <b>{oppName}</b> зовёт на реванш
        </span>
        <button type="button" className="btn gold" disabled={busy} onClick={() => void store.rematch('accept')}>
          Принять
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => void store.rematch('decline')}>
          Отклонить
        </button>
      </>
    );
  }
  return null;
}

/** Согласие на реванш создало новую партию (событие `rematch` или `rematchGameId` из `GET`): переходим в неё. */
export function useRematchRedirect(gameId: string) {
  const next = useOnlineStore((s) => (s.game?.id === gameId ? s.game.rematchGameId : null));
  const router = useRouter();
  useEffect(() => {
    // replace: «назад» из новой партии не возвращает в старую, которая сразу снова переправила бы сюда.
    if (next) {
      linkRematchSeries(gameId, next);
      router.replace(`/play/${next}`);
    }
  }, [gameId, next, router]);
}

/**
 * Реванш на первом шаге конца партии, рядом с «Итоги и разбор» (CHE-287). Одна кнопка на все состояния;
 * почему она ждёт или недоступна — в `note` под подписью. Отклонить предложение можно в баннере или на втором шаге.
 */
export function OnlineRematchChip() {
  const view = useRematchView();
  const busy = useOnlineStore((s) => s.rematchBusy);
  const { rematch } = useOnlineStore.getState();
  switch (view) {
    case 'none':
      return null; // зритель
    case 'wait':
      return <RematchChip label="Отменить" note="Ждём ответа…" busy={busy} onClick={() => void rematch('cancel')} />;
    case 'offer':
      return <RematchChip label="Принять реванш" gold busy={busy} onClick={() => void rematch('accept')} />;
    case 'idle':
      return <RematchChip busy={busy} onClick={() => void rematch('offer')} />;
    default:
      return <RematchChip disabled title={view === 'gone' ? 'Соперник ушёл' : 'Реванш отклонён'} />;
  }
}

/**
 * Ряд реванша под главной кнопкой — на втором шаге итога и в подвале разбора:
 * «Реванш / Новая партия», «Ждём ответа соперника… / Отменить», «Принять реванш / Отклонить».
 */
export function OnlineRematchRow({ primary = false }: { primary?: boolean }) {
  const view = useRematchView();
  const busy = useOnlineStore((s) => s.rematchBusy);
  const rated = useOnlineStore((s) => (s.game?.rated ? s.game.timeControl : null));
  const store = useOnlineStore.getState();
  if (view === 'wait') {
    return (
      <div className="rematch-wait" role="status">
        <span className="spin" aria-hidden />
        <span>Ждём ответа соперника…</span>
        <button type="button" className="btn" disabled={busy} onClick={() => void store.rematch('cancel')}>
          Отменить
        </button>
      </div>
    );
  }
  if (view === 'offer') {
    return (
      <div className="row">
        <button type="button" className="btn gold block" disabled={busy} onClick={() => void store.rematch('accept')}>
          Принять реванш
        </button>
        <button type="button" className="btn block" disabled={busy} onClick={() => void store.rematch('decline')}>
          Отклонить
        </button>
      </div>
    );
  }
  if (view === 'none') {
    // Зритель: реванша для него нет.
    return (
      <div className="row">
        <Link className="btn block" href="/play">
          Новая партия
        </Link>
        <Link className="btn block" href="/">
          На главную
        </Link>
      </div>
    );
  }
  const can = view === 'idle';
  const next = rated ? <NewRatedGame timeControl={rated} /> : <Link className="btn block" href="/play">Новая партия</Link>;
  return (
    <div className="row">
      <button
        type="button"
        className={`btn block${primary ? ' primary' : ''}`}
        disabled={!can || busy}
        aria-busy={busy}
        title={view === 'gone' ? 'Соперник ушёл' : view === 'declined' ? 'Реванш отклонён' : undefined}
        onClick={() => void store.rematch('offer')}
      >
        Реванш
      </button>
      {next}
    </div>
  );
}
