'use client';

import { useAccountDialog } from '@/features/account/accountDialog';
import { useSession } from '@/features/account/useSession';
import { CloseIcon } from '@/components/ui/icons';
import { GUEST_HINT_TEXT, useGuestHints, type GuestHintKind } from './guestHints';

/**
 * Одноразовая подсказка гостю о хранении прогресса в браузере (CHE-226).
 * У вошедшего игрока не показывается; закрывается одним нажатием и не возвращается после перезагрузки.
 */
export function GuestHintBanner({ kind, show = true }: { kind: GuestHintKind; show?: boolean }) {
  const { status } = useSession();
  const seen = useGuestHints((s) => Boolean(s.seen[kind]));
  const dismiss = useGuestHints((s) => s.dismiss);

  if (!show || status === 'account' || seen) return null;

  return (
    <div className="guest-hint-banner" role="note" data-testid={`guest-hint-${kind}`}>
      <span>{GUEST_HINT_TEXT[kind]}</span>
      <div className="guest-hint-acts">
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            dismiss(kind);
            useAccountDialog.getState().openAuth('register');
          }}
        >
          Войти
        </button>
        <button
          type="button"
          className="guest-hint-x"
          aria-label="Закрыть подсказку"
          onClick={() => dismiss(kind)}
        >
          <CloseIcon size={16} />
        </button>
      </div>
    </div>
  );
}
