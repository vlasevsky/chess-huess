'use client';

import type { Color } from '@chess/contract';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { FlagIcon } from '@/components/ui/icons';
import { trapFocus } from '@/components/ui/focusTrap';

/**
 * Общая модалка «Вопрос» (CHE-72, CHE-122): используется для сдачи, ничьей в Pass & Play,
 * отмены хода (CHE-106) и др. Фокус сразу на «Нет»; Esc и клик мимо — тоже «Нет», без автосброса.
 */
export function ConfirmDialog({
  title,
  detail,
  icon,
  yesLabel = 'Да',
  noLabel = 'Нет',
  danger = false,
  onYes,
  onNo,
}: {
  title: string;
  detail?: string;
  icon?: ReactNode;
  yesLabel?: string;
  noLabel?: string;
  danger?: boolean;
  onYes: () => void;
  onNo: () => void;
}) {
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
        aria-describedby={detail ? detailId : undefined}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onNo();
          }
          if (e.key === 'Tab') trapFocus(e, dialogRef.current);
        }}
      >
        {icon && (
          <span className="confirm-icon" aria-hidden>
            {icon}
          </span>
        )}
        <h2 className="h2" id={titleId}>
          {title}
        </h2>
        {detail && (
          <p className="confirm-detail" id={detailId}>
            {detail}
          </p>
        )}
        <div className="confirm-acts">
          <button type="button" className={danger ? 'btn danger armed' : 'btn primary'} onClick={onYes}>
            {yesLabel}
          </button>
          <button ref={noRef} type="button" className="btn" onClick={onNo}>
            {noLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * «Сдаться» (CHE-72): клик открывает вопрос «Вы уверены, что хотите сдаться?» с «Да» / «Нет».
 * Общая для всех режимов.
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
        <ConfirmDialog
          title="Вы уверены, что хотите сдаться?"
          detail={detail}
          icon={<FlagIcon size={26} />}
          danger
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

/** Ничья по согласию за одной доской («Вдвоём», CHE-122): модалка «Вопрос» с «Да» / «Нет», без автосброса. */
export function AgreeDrawButton({
  onAgree,
  disabled = false,
  turn = 'w',
}: {
  onAgree: () => void;
  disabled?: boolean;
  turn?: Color;
}) {
  const [open, setOpen] = useState(false);
  const title =
    turn === 'b'
      ? 'Чёрные предлагают ничью. Белые, согласны?'
      : 'Белые предлагают ничью. Чёрные, согласны?';
  return (
    <>
      <button
        type="button"
        className="btn"
        disabled={disabled}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        Ничья
      </button>
      {open && !disabled && (
        <ConfirmDialog
          title={title}
          detail="Партия завершится вничью по согласию сторон."
          onYes={() => {
            setOpen(false);
            onAgree();
          }}
          onNo={() => setOpen(false)}
        />
      )}
    </>
  );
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
