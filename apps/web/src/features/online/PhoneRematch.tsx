'use client';

import { useOnlineStore } from './onlineStore';
import { useRematchView } from './Rematch';

/**
 * Реванш одной кнопкой — на полосе под доской телефона (CHE-287). «Отклонить» — в баннере и на экране итога.
 * Реванша сейчас нет (отказ, соперник ушёл) — кнопки тоже нет: причина стоит рядом с кнопкой на экране итога.
 */
export function PhoneRematch() {
  const view = useRematchView();
  const busy = useOnlineStore((s) => s.rematchBusy);
  const { rematch } = useOnlineStore.getState();
  if (view === 'offer') {
    return (
      <button type="button" className="btn gold" disabled={busy} onClick={() => void rematch('accept')}>
        Принять реванш
      </button>
    );
  }
  if (view === 'wait') {
    return (
      <button type="button" className="btn" disabled={busy} onClick={() => void rematch('cancel')}>
        <span className="spin" aria-hidden />
        Отменить реванш
      </button>
    );
  }
  if (view !== 'idle') return null;
  return (
    <button type="button" className="btn" disabled={busy} aria-busy={busy} onClick={() => void rematch('offer')}>
      Реванш
    </button>
  );
}
