'use client';

import { useId, useState, type ReactNode } from 'react';
import { FlagIcon } from '@/components/ui/icons';
import { Modal, ModalClose, ModalTitle } from '@/components/ui/Modal';

/**
 * Общая модалка «Вопрос» (CHE-72, CHE-122): новая партия поверх незаконченной, уход из онлайн-партии.
 * Фокус сразу на безопасной кнопке; крестик, Esc и клик мимо — «Нет».
 * У сдачи своё окно с иллюстрацией — `ResignDialog`.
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
  detail?: ReactNode;
  icon?: ReactNode;
  yesLabel?: string;
  noLabel?: string;
  danger?: boolean;
  /** Нет — это не вопрос, а объяснение: остаётся одна кнопка. */
  onYes?: () => void;
  onNo: () => void;
}) {
  const detailId = useId();
  return (
    <Modal className="modal confirm-modal" role="alertdialog" describedBy={detail ? detailId : undefined} onClose={onNo}>
      <ModalClose />
      {icon && (
        <span className="confirm-icon" aria-hidden>
          {icon}
        </span>
      )}
      <ModalTitle>{title}</ModalTitle>
      {detail && (
        <div className="confirm-detail" id={detailId}>
          {detail}
        </div>
      )}
      <div className="confirm-acts">
        {onYes && (
          <button type="button" className={danger ? 'btn danger armed' : 'btn primary'} onClick={onYes}>
            {yesLabel}
          </button>
        )}
        <button type="button" data-autofocus className="btn" onClick={onNo}>
          {noLabel}
        </button>
      </div>
    </Modal>
  );
}

const ART = '/assets/theme/monsters';

/**
 * Вопрос о сдаче, один на все режимы и размеры экрана (CHE-267). Текст и кнопки — настоящие, картинки только украшают:
 * на невысоком экране сначала уходят монстры на ленте, потом уменьшается пешка.
 */
export function ResignDialog({ onYes, onNo }: { onYes: () => void; onNo: () => void }) {
  const detailId = useId();
  return (
    <Modal className="modal confirm-modal meta-modal resign-modal" role="alertdialog" describedBy={detailId} onClose={onNo}>
      <div className="meta-ribbon">
        <ModalTitle className="">
          <span>Сдаться?</span>
        </ModalTitle>
        <img className="resign-mon" src={`${ART}/surrender-green.webp`} alt="" width={268} height={216} draggable={false} />
        <img className="resign-mon blue" src={`${ART}/surrender-blue.webp`} alt="" width={420} height={236} draggable={false} />
      </div>
      <ModalClose art />
      <img className="resign-art" src={`${ART}/surrender-pawn.webp`} alt="" width={480} height={460} draggable={false} />
      <p className="confirm-detail" id={detailId}>
        Партия будет засчитана как поражение.
      </p>
      <div className="confirm-acts">
        <button type="button" data-autofocus className="btn primary" onClick={onNo}>
          Продолжить игру
        </button>
        <button type="button" className="btn danger armed" onClick={onYes}>
          Сдаться
        </button>
      </div>
    </Modal>
  );
}

/**
 * «Сдаться» (CHE-72): клик открывает вопрос «Сдаться?» — `ResignDialog`.
 * Общая для всех режимов.
 */
export function ResignButton({ onResign, disabled = false }: { onResign: () => void; disabled?: boolean }) {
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
