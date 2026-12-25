'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, type ReactNode } from 'react';
import { NewRatedGame } from '@/features/rated/NewRatedGame';
import { myColor, useOnlineStore } from './onlineStore';
import { linkRematchSeries } from './seriesStore';

/**
 * Состояние реванша онлайн-партии для меня (контракт §3, «Реванш»; docs/design/review.md, «Реванш»).
 * - `none` — реванша нет: партия не закончена (идёт, отменена) или я не участник;
 * - `idle` — можно предложить; `lost` — нет связи у меня; `away` — соперник пропал, ждём; `gone` — ушёл;
 * - `wait` — я предложил, ждём; `offer` — предложил соперник;
 * - `declined` — отказ, в этой партии реванша больше не будет (у обоих).
 */
export type RematchView = 'none' | 'idle' | 'lost' | 'away' | 'gone' | 'wait' | 'offer' | 'declined';

export function useRematchView(): RematchView {
  return useOnlineStore((s) => {
    const color = myColor(s.game, s.me);
    if (!s.game || !color || s.game.status !== 'finished') return 'none';
    const g = s.game;
    if (g.rematchDeclined) return 'declined';
    if (g.rematchOfferBy === color) return 'wait';
    if (g.rematchOfferBy) return 'offer';
    if (s.socket === 'reconnecting') return 'lost';
    return s.opponentAway ?? 'idle';
  });
}

/** Почему реванша сейчас нет или чего ждём — строкой у кнопки. null — объяснять нечего. */
function useRematchReason(view: RematchView): string | null {
  const away = useOnlineStore((s) => s.opponentAway);
  const expired = useOnlineStore((s) => s.rematchExpired);
  const untimed = useOnlineStore((s) => s.game?.timeControl === null);
  const declinedBy = useOnlineStore((s) => s.rematchDeclinedBy);
  const color = useOnlineStore((s) => myColor(s.game, s.me));
  switch (view) {
    case 'lost':
      return 'Нет связи. Реванш откроется, когда она вернётся.';
    case 'away':
      return 'Соперник не на связи, ждём до 30 секунд.';
    case 'gone':
      return `Соперник ушёл${expired ? ', предложение снято' : ''}. Реванш откроется, если он вернётся.`;
    case 'wait':
      return away && 'Соперник не на связи. Не вернётся за 30 секунд — предложение снимется.';
    case 'offer':
      if (away === 'away') return 'Соперник не на связи, но предложение в силе.';
      if (away === 'gone') return `Соперник ушёл. ${untimed ? 'Новая партия будет его ждать.' : 'Не вернётся — новая партия отменится.'}`;
      return null;
    case 'declined':
      return declinedBy === null ? 'Реванш отклонён.' : declinedBy === color ? 'Вы отказались от реванша.' : 'Соперник отказался от реванша.';
    default:
      return null;
  }
}

/**
 * Текст баннера у верхней кромки рамки: «Тихий Филин зовёт на реванш», «Соперник отказался от реванша».
 * Уход соперника — только у кнопки реванша: доску и итог он не закрывает (CHE-290). null — баннера нет.
 */
export function useRematchBanner(): ReactNode {
  const view = useRematchView();
  const busy = useOnlineStore((s) => s.rematchBusy);
  const declinedBy = useOnlineStore((s) => s.rematchDeclinedBy);
  const away = useOnlineStore((s) => s.opponentAway !== null);
  const color = useOnlineStore((s) => myColor(s.game, s.me));
  const oppName = useOnlineStore((s) => {
    const c = myColor(s.game, s.me);
    const info = c === 'w' ? s.game?.black : s.game?.white;
    return info?.displayName || 'Соперник';
  });
  const store = useOnlineStore.getState();
  if (view === 'declined') {
    // Отказался я сам — баннер не нужен, кнопка просто неактивна.
    if (declinedBy === color) return null;
    return declinedBy ? 'Соперник отказался от реванша' : 'Реванш отклонён';
  }
  if (view === 'offer' && !away) {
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
 * Ряд реванша под главной кнопкой — в карточке итога и в подвале разбора:
 * «Реванш / Новая партия», «Ждём ответа соперника… / Отменить», «Принять реванш / Отклонить». Под ним — причина, если реванша нет.
 */
export function OnlineRematchRow({ primary = false }: { primary?: boolean }) {
  const view = useRematchView();
  const reason = useRematchReason(view);
  const noteId = useId();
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
  return (
    <div className="rematch">
      <RematchButtons view={view} primary={primary} noteId={reason ? noteId : undefined} />
      {/* Всегда на месте: скринридер читает изменения только в уже стоящем блоке. */}
      <p id={noteId} className="rematch-note" role="status" data-testid="rematch-note">
        {reason}
      </p>
    </div>
  );
}

function RematchButtons({ view, primary, noteId }: { view: RematchView; primary: boolean; noteId: string | undefined }) {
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
        <button type="button" className="btn gold block" disabled={busy} aria-describedby={noteId} onClick={() => void store.rematch('accept')}>
          Принять реванш
        </button>
        <button type="button" className="btn block" disabled={busy} onClick={() => void store.rematch('decline')}>
          Отклонить
        </button>
      </div>
    );
  }
  const next = rated ? <NewRatedGame timeControl={rated} /> : <Link className="btn block" href="/play">Новая партия</Link>;
  return (
    <div className="row">
      <button
        type="button"
        className={`btn block${primary ? ' primary' : ''}`}
        disabled={view !== 'idle' || busy}
        aria-busy={busy}
        aria-describedby={noteId}
        onClick={() => void store.rematch('offer')}
      >
        Реванш
      </button>
      {next}
    </div>
  );
}
