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
  ribbon,
  art,
  fullArt,
  yesLabel = 'Да',
  noLabel = 'Нет',
  danger = false,
  onYes,
  onNo,
}: {
  title: string;
  detail?: string;
  icon?: ReactNode;
  ribbon?: string;
  art?: string;
  fullArt?: string;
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

  if (fullArt) {
    return createPortal(
      <div className="scrim modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onNo()}>
        <div
          ref={dialogRef}
          className="surrender-full-dialog"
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
          <h2 className="visually-hidden" id={titleId}>
            {title}
          </h2>
          {detail && (
            <p className="visually-hidden" id={detailId}>
              {detail}
            </p>
          )}
          <img className="surrender-full-img" src={fullArt} alt="" draggable={false} />
          <button type="button" className="surrender-hit surrender-hit-close" aria-label="Закрыть" onClick={onNo} />
          <button type="button" className="surrender-hit surrender-hit-yes" aria-label={yesLabel} onClick={onYes}>
            <span className="visually-hidden">{yesLabel}</span>
          </button>
          <button ref={noRef} type="button" className="surrender-hit surrender-hit-no" aria-label={noLabel} onClick={onNo}>
            <span className="visually-hidden">{noLabel}</span>
          </button>
        </div>
      </div>,
      document.body,
    );
  }

  return createPortal(
    <div className="scrim modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onNo()}>
      <div
        ref={dialogRef}
        className={`modal confirm-modal${ribbon ? ' meta-modal surrender-modal' : ''}`}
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
        {ribbon && (
          <>
            <div className="meta-ribbon" aria-hidden>
              <span>{ribbon}</span>
            </div>
            <button type="button" className="meta-close" aria-label="Закрыть" onClick={onNo}>
              ✕
            </button>
          </>
        )}
        {art ? (
          <img className="confirm-art" src={art} alt="" width={210} height={160} draggable={false} />
        ) : (
          icon && (
            <span className="confirm-icon" aria-hidden>
              {icon}
            </span>
          )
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
          <button type="button" className={danger ? 'btn danger armed confirm-yes-danger' : 'btn primary'} onClick={onYes}>
            {yesLabel}
          </button>
          <button ref={noRef} type="button" className={ribbon ? 'btn confirm-no-safe' : 'btn'} onClick={onNo}>
            {noLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Вопрос о сдаче, один на все режимы и размеры экрана. */
export function ResignDialog({ detail = 'Партия будет засчитана как поражение.', onYes, onNo }: { detail?: string; onYes: () => void; onNo: () => void }) {
  return (
    <ConfirmDialog
      title="Вы уверены, что хотите сдаться?"
      detail={detail}
      fullArt="/assets/theme/monsters/surrender-full.png"
      danger
      onYes={onYes}
      onNo={onNo}
    />
  );
}

/**
 * «Сдаться» (CHE-72): клик открывает вопрос «Вы уверены, что хотите сдаться?» с «Да» / «Нет».
 * Общая для всех режимов.
 */
export function ResignButton({
  onResign,
  disabled = false,
  detail,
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

/** Вопрос второму игроку за той же доской: согласен ли он на ничью. */
export function AgreeDrawDialog({ turn, onYes, onNo }: { turn: Color; onYes: () => void; onNo: () => void }) {
  return (
    <ConfirmDialog
      title={turn === 'b' ? 'Чёрные предлагают ничью. Белые, согласны?' : 'Белые предлагают ничью. Чёрные, согласны?'}
      detail="Партия завершится вничью по согласию сторон."
      onYes={onYes}
      onNo={onNo}
    />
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
        <AgreeDrawDialog
          turn={turn}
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
    <button
      type="button"
      className={offer === 'mine' ? 'btn offered' : 'btn'}
      disabled={disabled || offer === 'mine'}
      onClick={onOffer}
    >
      {offer === 'mine' ? 'Предложено' : 'Ничья'}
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
