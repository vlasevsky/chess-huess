'use client';

import { AlertIcon } from '@/components/ui/icons';
import { Modal, ModalHead, ModalTitle } from '@/components/ui/Modal';
import { brainsText } from '@/features/shop/brainsText';
import { confirmGuestImport, declineGuestImport, useProgressSync } from './progressSync';

const plural = new Intl.PluralRules('ru');

function monstersText(n: number): string {
  const word = { one: 'монстр', few: 'монстра' }[plural.select(n) as 'one' | 'few'] ?? 'монстров';
  return `${n}\u00a0${word}`;
}

function skinsText(n: number): string {
  const word = { one: 'скин', few: 'скина' }[plural.select(n) as 'one' | 'few'] ?? 'скинов';
  return `${n}\u00a0${word}`;
}

/**
 * Окно предпросмотра и подтверждения переноса прогресса гостя в аккаунт (CHE-229).
 * Показывает точный расчёт сервера (монстры, скины, мозги, баланс после) и не стирает
 * локальные данные до подтверждённого ответа сервера.
 */
export function GuestImportModal() {
  const open = useProgressSync((s) => s.importOpen);
  const preview = useProgressSync((s) => s.importPreview);
  const busy = useProgressSync((s) => s.importBusy);
  const error = useProgressSync((s) => s.importError);

  if (!open || !preview || preview.status !== 'ready') return null;

  const summary = `Перенесём: ${monstersText(preview.monsters.length)}, ${skinsText(preview.skins.length)}, ${brainsText(preview.brains)}`;

  return (
    <Modal
      className="modal guest-import-modal"
      testId="guest-import-modal"
      onClose={() => {
        if (!busy) declineGuestImport();
      }}
    >
      <ModalHead>
        <ModalTitle>Перенести прогресс?</ModalTitle>
      </ModalHead>
      <div className="modal-body">
        <p className="guest-import-summary" data-testid="guest-import-summary">
          {summary}
        </p>
        <dl className="guest-import-list">
          <div>
            <dt>Монстры в альбом</dt>
            <dd data-testid="guest-import-monsters">{preview.monsters.length}</dd>
          </div>
          <div>
            <dt>Скины</dt>
            <dd data-testid="guest-import-skins">{preview.skins.length}</dd>
          </div>
          <div>
            <dt>Мозги к переносу</dt>
            <dd data-testid="guest-import-brains">+{preview.brains}</dd>
          </div>
          <div>
            <dt>Баланс после переноса</dt>
            <dd data-testid="guest-import-balance-after">{preview.balanceAfter}</dd>
          </div>
          <div>
            <dt>Серия подарка дня</dt>
            <dd>День {preview.bonusDay}</dd>
          </div>
        </dl>
        <p className="hint-text">
          Перенос выполняется один раз на аккаунт. До ответа сервера локальный прогресс в браузере сохранится.
        </p>
        {error && (
          <div className="notice" role="alert" data-testid="guest-import-error">
            <AlertIcon />
            <div>
              <p>{error}</p>
            </div>
          </div>
        )}
      </div>
      <footer className="modal-foot">
        <div className="row">
          <button type="button" className="btn" disabled={busy} onClick={declineGuestImport}>
            Не переносить
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={busy}
            aria-busy={busy}
            data-testid="guest-import-confirm"
            onClick={() => void confirmGuestImport()}
          >
            {busy ? 'Переносим…' : error ? 'Повторить' : 'Перенести прогресс'}
          </button>
        </div>
      </footer>
    </Modal>
  );
}
