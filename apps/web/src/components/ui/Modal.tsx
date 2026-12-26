'use client';

import { createContext, useContext, useEffect, useId, useMemo, useRef, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon } from './icons';
import { keyboardOpen } from './keyboard';
import { pushModal } from './modalStack';

const ModalContext = createContext<{ titleId: string; onClose: (event: MouseEvent) => void } | null>(null);

function useModalContext() {
  const context = useContext(ModalContext);
  if (!context) throw new Error('Заголовок и крестик живут внутри <Modal>');
  return context;
}

/**
 * Общий каркас окна (CHE-275, docs/design/windows.md): поверх экрана, Tab не выходит, Esc и клик мимо зовут `onClose`
 * верхнего окна, фокус сначала на `data-autofocus` или крестике, потом возвращается к тому, кто открыл.
 * Внутри — `ModalHead` или `ArtHead` (заголовок и крестик), содержимое, действия.
 */
export function Modal({
  className,
  scrimClassName,
  onClose,
  ignoreCloseClick,
  role = 'dialog',
  testId,
  describedBy,
  children,
}: {
  className: string;
  scrimClassName?: string;
  onClose: () => void;
  /** Повторный клик попал на подложку или крестик. Esc остаётся отдельным действием. */
  ignoreCloseClick?: (event: MouseEvent) => boolean;
  role?: 'dialog' | 'alertdialog';
  testId?: string;
  describedBy?: string;
  children: ReactNode;
}) {
  const titleId = useId();
  const root = useRef<HTMLDivElement>(null);
  const pressedOutside = useRef(false);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => pushModal(root.current!, () => close.current()), []);
  const context = useMemo(() => ({
    titleId,
    onClose: (event: MouseEvent) => {
      if (!ignoreCloseClick?.(event)) onClose();
    },
  }), [titleId, onClose, ignoreCloseClick]);

  return createPortal(
    <div
      className={`scrim ${scrimClassName ?? 'modal-backdrop'}`}
      // Закрывает полный клик мимо окна, а не нажатие: иначе касание досталось бы кнопке под окном.
      // Касание при открытой клавиатуре прячет её, а не окно.
      onPointerDown={(e) => {
        pressedOutside.current = e.target === e.currentTarget && !keyboardOpen();
      }}
      onClick={(e) => {
        // Второй щелчок двойного по кнопке, открывшей окно, попадает на подложку: он ничего не закрывает.
        if (e.target === e.currentTarget && pressedOutside.current && e.detail < 2) context.onClose(e);
      }}
    >
      <div
        ref={root}
        className={className}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={describedBy}
        tabIndex={-1} // после клика по тексту фокус остаётся в окне
        data-testid={testId}
      >
        <ModalContext value={context}>{children}</ModalContext>
      </div>
    </div>,
    document.body,
  );
}

/** Название окна: его произносит скринридер. `hidden` — видимое название нарисовано на ленте. */
export function ModalTitle({ className = 'h2', hidden, children }: { className?: string; hidden?: boolean; children: ReactNode }) {
  const { titleId } = useModalContext();
  return (
    <h2 className={hidden ? 'visually-hidden' : className} id={titleId}>
      {children}
    </h2>
  );
}

/** Крестик. `art` — красный кружок окон с лентой. Закрывает так же, как Esc. */
export function ModalClose({ art, className }: { art?: boolean; className?: string }) {
  const { onClose } = useModalContext();
  return (
    <button type="button" className={className ?? (art ? 'meta-close' : 'x')} aria-label="Закрыть" data-modal-close onClick={onClose}>
      {art ? '✕' : <CloseIcon />}
    </button>
  );
}

/** Шапка обычного окна: заголовок слева, крестик справа. */
export function ModalHead({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <header className="modal-head">
      {children}
      {aside}
      <ModalClose />
    </header>
  );
}

/** Шапка окна с лентой: `children` — рисунок ленты со словами. */
export function ArtHead({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      {children}
      <ModalTitle hidden>{title}</ModalTitle>
      <ModalClose art />
    </>
  );
}
