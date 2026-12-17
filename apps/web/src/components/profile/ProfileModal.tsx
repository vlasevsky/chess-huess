'use client';

import type { AvatarId } from '@chess/contract';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AVATARS, NAME_MAX, nameError, nameLength } from '@/features/profile/profile';
import { useProfile } from '@/features/profile/profileStore';
import { syncProfile } from '@/features/profile/sync';
import { useSettings } from '@/features/settings/settingsStore';
import { Avatar } from './Avatar';

/**
 * Модалка профиля и настроек (UX/UI §6): ник, аватар, «доступные ходы», «автоферзь», «предходы».
 * Правки живут в черновике и применяются только по «Сохранить»; Esc и клик мимо — отмена.
 */
export function ProfileModal({ onClose }: { onClose: () => void }) {
  const profile = useProfile.getState();
  const settings = useSettings.getState();
  const [name, setName] = useState(profile.displayName);
  const [avatar, setAvatar] = useState<AvatarId>(profile.avatar);
  const [showMoves, setShowMoves] = useState(settings.showMoves);
  const [autoQueen, setAutoQueen] = useState(settings.autoQueen);
  const [premoves, setPremoves] = useState(settings.premoves);
  const premovesHintId = useId();
  const error = nameError(name);
  const titleId = useId();
  const nameId = useId();
  const hintId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    return () => back?.focus?.();
  }, []);

  const save = () => {
    if (error) return;
    useProfile.getState().setProfile({ displayName: name, avatar });
    useSettings.getState().setSettings({ showMoves, autoQueen, premoves });
    // Ник и аватар уходят сопернику через сервер; без сервера остаются локально.
    void syncProfile({ createGuest: false });
    onClose();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
    }
    if (e.key === 'Tab') trapFocus(e, dialogRef.current);
  };

  // Портал: панель партии с backdrop-filter иначе станет контейнером для position: fixed.
  return createPortal(
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={dialogRef}
        className="modal profile-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <h2 id={titleId}>Профиль и настройки</h2>

          <label className="field-label" htmlFor={nameId}>
            Ник
          </label>
          <div className="profile-name">
            <input
              ref={inputRef}
              id={nameId}
              className="text-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={hintId}
              autoComplete="nickname"
              spellCheck={false}
            />
            <span id={hintId} className={`field-hint${error ? ' error' : ''}`} aria-live="polite">
              {error ?? `${nameLength(name.trim())}/${NAME_MAX}`}
            </span>
          </div>

          <fieldset className="profile-avatars">
            <legend className="field-label">Аватар</legend>
            {AVATARS.map((a) => (
              <label key={a.id} className={`avatar-option${avatar === a.id ? ' checked' : ''}`}>
                <input
                  type="radio"
                  name="avatar"
                  value={a.id}
                  checked={avatar === a.id}
                  onChange={() => setAvatar(a.id)}
                  className="visually-hidden"
                />
                <Avatar id={a.id} size={64} />
                <span>{a.name}</span>
              </label>
            ))}
          </fieldset>

          <fieldset className="profile-settings">
            <legend className="field-label">Настройки</legend>
            <label className="setting-toggle">
              <input type="checkbox" checked={showMoves} onChange={(e) => setShowMoves(e.target.checked)} />
              Показывать доступные ходы
            </label>
            <label className="setting-toggle">
              <input type="checkbox" checked={autoQueen} onChange={(e) => setAutoQueen(e.target.checked)} />
              Автоматически превращать пешку в ферзя
            </label>
            <label className="setting-toggle">
              <input
                type="checkbox"
                checked={premoves}
                onChange={(e) => setPremoves(e.target.checked)}
                aria-describedby={premovesHintId}
              />
              <span className="setting-text">
                Предходы
                <small id={premovesHintId}>Запланировать свой ход, пока думает соперник.</small>
              </span>
            </label>
          </fieldset>

          <div className="play-actions">
            <button type="submit" className="btn primary" disabled={!!error}>
              Сохранить
            </button>
            <button type="button" className="btn" onClick={onClose}>
              Отмена
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), [href], [tabindex]:not([tabindex="-1"])';

/** Tab не уходит за пределы модалки. */
function trapFocus(e: React.KeyboardEvent, root: HTMLElement | null) {
  if (!root) return;
  // Радио-группа даёт в Tab-порядок только выбранную кнопку.
  const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => !(el instanceof HTMLInputElement && el.type === 'radio' && !el.checked),
  );
  const first = items[0];
  const last = items.at(-1);
  if (!first || !last) return;
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}
