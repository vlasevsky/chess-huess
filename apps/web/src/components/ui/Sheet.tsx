'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon } from './icons';
import { trapFocus } from './focusTrap';

/**
 * Меню снизу на телефоне (CHE-245). Касание мимо, крестик и Esc закрывают, фокус возвращается на кнопку.
 * `pinned` — под заголовком, при прокрутке меню остаётся на месте (часы, CHE-283).
 */
export function Sheet({ title, onClose, pinned, children }: { title: string; onClose: () => void; pinned?: ReactNode; children: ReactNode }) {
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    ref.current?.focus({ preventScroll: true });
    return () => back?.focus?.({ preventScroll: true });
  }, []);
  return createPortal(
    <div className="scrim ph-scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        className="ph-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onClose();
          }
          if (e.key === 'Tab') trapFocus(e, ref.current);
        }}
      >
        <div className="ph-sheet-top">
          <header className="ph-sheet-head">
            <h2 id={titleId}>{title}</h2>
            <button type="button" className="ph-head-btn" aria-label="Закрыть" onClick={onClose}>
              <CloseIcon size={22} />
            </button>
          </header>
          {pinned}
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
