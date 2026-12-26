'use client';

import type { UUID } from '@chess/contract';
import { useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from '@/components/game/GameActions';
import { AlertIcon, MoreIcon } from '@/components/ui/icons';
import { clearHistory } from './historyStore';
import type { History } from './useHistory';

const plural = new Intl.PluralRules('ru');
const GAMES: Record<string, string> = { one: 'партия', few: 'партии' };
export const gamesText = (n: number) => `${n}\u00a0${GAMES[plural.select(n)] ?? 'партий'}`;

/** «Ещё» у списка партий (CHE-293): очистка истории с вопросом, чтобы её не нажали случайно. */
export function HistoryMenu({ history, account }: { history: History; account: UUID | null }) {
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const item = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    item.current?.focus({ preventScroll: true });
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  if (!history.last && history.clearable.length === 0) return null;
  return (
    <div
      className="hist-menu"
      ref={root}
      onKeyDown={(e) => {
        if (!open || (e.key !== 'Escape' && e.key !== 'Tab')) return;
        if (e.key === 'Escape') e.stopPropagation();
        setOpen(false);
        button.current?.focus();
      }}
    >
      <button
        ref={button}
        type="button"
        className="hist-menu-btn"
        aria-label="Ещё действия с историей"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <MoreIcon />
      </button>
      {open && (
        <div className="hist-menu-list" role="menu" aria-label="Действия с историей">
          <button
            ref={item}
            type="button"
            role="menuitem"
            onClick={() => {
              // Окно вернёт фокус туда, где он был при открытии: пункта меню уже не будет.
              button.current?.focus();
              setOpen(false);
              setAsking(true);
            }}
          >
            Очистить историю
          </button>
        </div>
      )}
      {asking && <ClearDialog history={history} account={account} onClose={() => setAsking(false)} />}
    </div>
  );
}

/** Что исчезнет и что останется. Партии аккаунта лежат на сервере, удаления в контракте нет: говорим прямо. */
function ClearDialog({ history, account, onClose }: { history: History; account: UUID | null; onClose: () => void }) {
  const { clearable, pending } = history;
  if (account && clearable.length === 0) {
    return (
      <ConfirmDialog
        title="История хранится в аккаунте"
        detail={
          <>
            <p>Партии и счёт лежат на сервере, удалить их отсюда нельзя.</p>
            <p>Скрыть историю от других игроков можно в разделе «Аккаунт».</p>
          </>
        }
        noLabel="Понятно"
        onNo={onClose}
      />
    );
  }
  const online = clearable.some((e) => e.mode === 'online');
  return (
    <ConfirmDialog
      title="Очистить историю?"
      icon={<AlertIcon size={26} />}
      detail={
        account ? (
          <>
            <p>
              <b>Удалится:</b> {gamesText(clearable.length)} с пометкой «Только в этом браузере». В аккаунте таких партий нет, вернуть не
              получится.
            </p>
            <p>
              <b>Останется:</b> партии и счёт аккаунта{pending > 0 && ', а также партии, которые ждут отправки'}. Удалить партии с сервера отсюда
              нельзя.
            </p>
          </>
        ) : (
          <>
            <p>
              <b>Удалится:</b> {gamesText(clearable.length)} и счёт в этом браузере. Вернуть не получится.
            </p>
            <p>
              <b>Останется:</b> мозги, монстры и награды{online && ', а онлайн-партии — на сервере и у соперников'}.
            </p>
          </>
        )
      }
      yesLabel="Очистить"
      noLabel="Отмена"
      danger
      onYes={() => {
        clearHistory(account);
        onClose();
      }}
      onNo={onClose}
    />
  );
}
