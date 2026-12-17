'use client';

import { FlagIcon } from '@/components/ui/icons';
import { ConfirmButton } from './ConfirmButton';

/** «Сдаться» с подтверждением в 2 клика. Общая для всех режимов. */
export function ResignButton({ onResign, disabled }: { onResign: () => void; disabled?: boolean }) {
  return (
    <ConfirmButton
      label="Сдаться"
      confirmLabel="Точно сдаться?"
      danger
      icon={<FlagIcon />}
      onConfirm={onResign}
      disabled={disabled}
    />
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
