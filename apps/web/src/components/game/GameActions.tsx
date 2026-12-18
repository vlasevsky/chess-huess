'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FlagIcon } from '@/components/ui/icons';
import { trapFocus } from '@/components/ui/focusTrap';
import { ConfirmButton } from './ConfirmButton';

/**
 * «Сдаться» (CHE-72): клик открывает вопрос «Вы уверены, что хотите сдаться?» с «Да» / «Нет».
 * Общая для всех режимов. Фокус сразу на «Нет»; Esc и клик мимо — тоже «Нет».
 * `detail` — уточнение под вопросом (на одном экране — какая сторона сдаётся).
 * Когда партия кончается, кнопка уходит из подвала — диалог закрывается вместе с ней.
 */
export function ResignButton({
  onResign,
  disabled = false,
  detail = 'Партия будет засчитана как поражение.',
}: {
  onResign: () => void;
  disabled?: boolean;
  detail?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="btn danger"
        disabled={disabled}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <FlagIcon />
        Сдаться
      </button>
      {open && !disabled && (
        <ResignDialog
          detail={detail}
          onYes={() => {
            setOpen(false);
            onResign();
          }}
          onNo={() => setOpen(false)}
        />
      )}
    </>
  );
}

function ResignDialog({ detail, onYes, onNo }: { detail: string; onYes: () => void; onNo: () => void }) {
  const titleId = useId();
  const detailId = useId();
  const noRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    noRef.current?.focus();
    return () => back?.focus?.();
  }, []);

  return createPortal(
    <div className="scrim modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onNo()}>
      <div
        ref={dialogRef}
        className="modal confirm-modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={detailId}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onNo();
          }
          if (e.key === 'Tab') trapFocus(e, dialogRef.current);
        }}
      >
        <span className="confirm-icon" aria-hidden>
          <FlagIcon size={26} />
        </span>
        <h2 className="h2" id={titleId}>
          Вы уверены, что хотите сдаться?
        </h2>
        <p className="confirm-detail" id={detailId}>
          {detail}
        </p>
        <div className="confirm-acts">
          <button type="button" className="btn danger armed" onClick={onYes}>
            Да
          </button>
          <button ref={noRef} type="button" className="btn" onClick={onNo}>
            Нет
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Ничья по согласию за одной доской («Вдвоём»): оба рядом, поэтому достаточно подтверждения. */
export function AgreeDrawButton({ onAgree, disabled }: { onAgree: () => void; disabled?: boolean }) {
  return <ConfirmButton label="Ничья" confirmLabel="Оба согласны?" onConfirm={onAgree} disabled={disabled} />;
}

/** Кто предложил ничью в онлайне: я, соперник или никто. */
export type DrawOfferState = 'mine' | 'theirs' | null;

/** «Предложить ничью» (онлайн): пока предложение висит, кнопка неактивна. */
export function OfferDrawButton({
  offer,
  onOffer,
  disabled = false,
}: {
  offer: DrawOfferState;
  onOffer: () => void;
  disabled?: boolean;
}) {
  return (
    <button type="button" className="btn" disabled={disabled || offer === 'mine'} onClick={onOffer}>
      {offer === 'mine' ? 'Ничья предложена' : 'Предложить ничью'}
    </button>
  );
}

/** Входящее предложение ничьей (онлайн): принять или отклонить. */
export function DrawOfferNotice({ onAccept, onDecline }: { onAccept: () => void; onDecline: () => void }) {
  return (
    <div className="offer play-offer" role="status">
      <p>Соперник предлагает ничью</p>
      <div className="row">
        <button type="button" className="btn gold" onClick={onAccept}>
          Принять
        </button>
        <button type="button" className="btn" onClick={onDecline}>
          Отклонить
        </button>
      </div>
    </div>
  );
}
