'use client';

import { REACTION_LABELS, type Color } from '@chess/contract';
import { useEffect, useRef, useState } from 'react';
import { EMOTE_MS } from './emotes';
import { useOnlineStore } from './onlineStore';

/** Сколько ждём ответа на «Скрыть до конца партии». */
const ASK_MS = 5000;

/** Облачко эмоции на плашке отправителя (docs/design/match.md, «Эмоции»). По облачку соперника можно нажать. */
export function EmoteBubble({ color, mine }: { color: Color; mine: boolean }) {
  const reaction = useOnlineStore((s) => s.reactions[color]);
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!reaction) return;
    const id = window.setTimeout(() => useOnlineStore.getState().clearReaction(color, reaction.at), EMOTE_MS);
    return () => window.clearTimeout(id);
  }, [color, reaction]);

  const text = reaction ? REACTION_LABELS[reaction.code] : '';
  const bubble = { className: 'emote', 'data-testid': `reaction-bubble-${color}` };
  return (
    <>
      <span className="visually-hidden" aria-live="polite">
        {text}
      </span>
      {asking ? (
        <HideEmotes onClose={() => setAsking(false)} />
      ) : (
        reaction &&
        (mine ? (
          <span key={reaction.at} {...bubble} aria-hidden>
            {text}
          </span>
        ) : (
          <button key={reaction.at} {...bubble} type="button" title="Скрыть реакции соперника" aria-label={`${text} Скрыть реакции соперника`} onClick={() => setAsking(true)}>
            {text}
          </button>
        ))
      )}
    </>
  );
}

/** Кнопка на месте облачка: доску и часы не закрывает. Касание мимо, Esc и 5 секунд её убирают. */
function HideEmotes({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    const outside = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close.current();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    const id = window.setTimeout(() => close.current(), ASK_MS);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', key);
    };
  }, []);
  return (
    <button
      ref={ref}
      type="button"
      className="emote-hide"
      onClick={() => {
        useOnlineStore.getState().hideEmotes();
        onClose();
      }}
    >
      Скрыть до конца партии
    </button>
  );
}
