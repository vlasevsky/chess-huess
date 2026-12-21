'use client';

import type { AvatarId } from '@chess/contract';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AVATARS, cleanName, NAME_MAX, nameError, nameLength } from '@/features/profile/profile';
import { useProfile } from '@/features/profile/profileStore';
import { syncProfile } from '@/features/profile/sync';
import { useSettings } from '@/features/settings/settingsStore';
import { AccountSection } from '@/components/account/AccountSection';
import { TextField } from '@/components/ui/TextField';
import { AlertIcon, CheckIcon, CloseIcon } from '@/components/ui/icons';
import { saveAccount } from '@/features/account/account';
import { accountError } from '@/features/account/errors';
import { useSession } from '@/features/account/useSession';
import { usernameError, USERNAME_MAX } from '@/features/account/validate';
import { errorCode } from '@/features/online/api';
import { Avatar } from './Avatar';
import { trapFocus } from '@/components/ui/focusTrap';

/**
 * Модалка профиля и настроек (docs/design/profile.md): аватарка, ник, аккаунт, «доступные ходы», «автоферзь»,
 * «предходы» (CHE-62).
 * Правки живут в черновике и применяются только по «Сохранить»; Esc и клик мимо — отмена.
 */
export function ProfileModal({ welcome = false, onClose }: { welcome?: boolean; onClose: () => void }) {
  const profile = useProfile.getState();
  const settings = useSettings.getState();
  const [name, setName] = useState(profile.displayName);
  const [avatar, setAvatar] = useState<AvatarId>(profile.avatar);
  const [showMoves, setShowMoves] = useState(settings.showMoves);
  const [autoQueen, setAutoQueen] = useState(settings.autoQueen);
  const [premoves, setPremoves] = useState(settings.premoves);
  const [showCoords, setShowCoords] = useState(settings.showCoords);
  const premovesHintId = useId();
  const error = nameError(name);
  const session = useSession();
  const account = session.status === 'account' ? session.profile : null;
  const [username, setUsername] = useState(account?.username ?? '');
  const [takenName, setTakenName] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const loginError = !account ? null : username === takenName ? 'Это имя уже занято.' : usernameError(username);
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

  const save = async () => {
    if (error || loginError || saving) return;
    if (account) {
      // У аккаунта источник истины — сервер: сначала он, потом закрываем.
      setSaving(true);
      setFailure(null);
      const displayName = cleanName(name);
      const nick = username.trim();
      try {
        await saveAccount({
          ...(displayName !== account.displayName ? { displayName } : {}),
          ...(avatar !== account.avatar ? { avatar } : {}),
          ...(nick !== account.username ? { username: nick } : {}),
        });
      } catch (e) {
        setSaving(false);
        if (errorCode(e) === 'username_taken') setTakenName(username);
        else setFailure(accountError(e));
        return;
      }
    } else {
      useProfile.getState().setProfile({ displayName: name, avatar });
      // Ник и аватар уходят сопернику через сервер; без сервера остаются локально.
      void syncProfile({ createGuest: false });
    }
    useSettings.getState().setSettings({
      showMoves,
      autoQueen,
      premoves,
      notation: 'figurine',
      showCoords,
      pieceSet: 'master-hall',
    });
    onClose();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
    }
    if (e.key === 'Tab') trapFocus(e, dialogRef.current);
  };

  // Портал: модалка поверх всего экрана, независимо от того, где стоит кнопка.
  return createPortal(
    <div className="scrim modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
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
            void save();
          }}
        >
          <header className="modal-head">
            <h2 className="h2" id={titleId}>
              Профиль и настройки
            </h2>
            <button type="button" className="x" aria-label="Закрыть" onClick={onClose}>
              <CloseIcon />
            </button>
          </header>

          <div className="modal-body">
            {welcome && account && (
              <p className="acc-welcome" role="status">
                <CheckIcon size={18} /> Аккаунт создан. Проверьте ник и имя для друзей.
              </p>
            )}
            <fieldset className="group">
              <legend className="label">Аватарка</legend>
              <div className="avatars">
                {AVATARS.map((a) => (
                  <label key={a.id} className={`av${avatar === a.id ? ' on' : ''}`}>
                    <input
                      type="radio"
                      name="avatar"
                      value={a.id}
                      checked={avatar === a.id}
                      onChange={() => setAvatar(a.id)}
                      className="visually-hidden"
                    />
                    <Avatar id={a.id} size={104} />
                    <span className="nm">{a.name}</span>
                    <span className="tick" aria-hidden>
                      <CheckIcon size={15} />
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="group">
              <label className="label" htmlFor={nameId}>
                Ник
              </label>
              <div className={`field${error ? ' invalid' : ''}`}>
                <input
                  ref={inputRef}
                  id={nameId}
                  value={name}
                  maxLength={24}
                  onChange={(e) => setName(e.target.value)}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={hintId}
                  autoComplete="nickname"
                  spellCheck={false}
                />
                <span className="count" aria-hidden>
                  {nameLength(name.trim())}/{NAME_MAX}
                </span>
              </div>
              {error ? (
                <p id={hintId} className="err" role="alert">
                  {error}
                </p>
              ) : (
                <p id={hintId} className="hint-text">
                  Его видят соперники на плашке. От 1 до {NAME_MAX} символов.
                </p>
              )}
            </div>

            {account && (
              <TextField
                label="Имя для друзей"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={USERNAME_MAX}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                error={loginError}
                hint="По нему вас найдут. Латинские буквы, цифры и _."
              />
            )}

            <AccountSection onLogout={onClose} />

            <fieldset className="group">
              <legend className="label">Игра</legend>
              <div className="toggles">
                <label className="toggle">
                  <span>
                    <b>Показывать доступные ходы</b>
                    <small>Точки на клетках, куда может пойти фигура.</small>
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    className="switch"
                    aria-label="Показывать доступные ходы"
                    checked={showMoves}
                    onChange={(e) => setShowMoves(e.target.checked)}
                  />
                </label>
                <label className="toggle">
                  <span>
                    <b>Сразу превращать пешку в ферзя</b>
                    <small>Без меню выбора фигуры.</small>
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    className="switch"
                    aria-label="Сразу превращать пешку в ферзя"
                    checked={autoQueen}
                    onChange={(e) => setAutoQueen(e.target.checked)}
                  />
                </label>
                <label className="toggle">
                  <span>
                    <b>Предходы</b>
                    <small id={premovesHintId}>Запланировать свой ход, пока думает соперник.</small>
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    className="switch"
                    aria-label="Предходы"
                    aria-describedby={premovesHintId}
                    checked={premoves}
                    onChange={(e) => setPremoves(e.target.checked)}
                  />
                </label>
                <label className="toggle">
                  <span>
                    <b>Координаты на доске</b>
                    <small>Подписи полей a–h и 1–8 в углах крайних клеток.</small>
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    className="switch"
                    aria-label="Координаты на доске"
                    checked={showCoords}
                    onChange={(e) => setShowCoords(e.target.checked)}
                  />
                </label>
              </div>
            </fieldset>
          </div>

          <footer className="modal-foot">
            {failure ? (
              <p className="err" role="alert">
                <AlertIcon size={16} /> {failure}
              </p>
            ) : (
              <span className="note">{account ? 'Настройки игры — на этом устройстве.' : 'Хранится на этом устройстве.'}</span>
            )}
            <div className="row">
              <button type="button" className="btn" onClick={onClose}>
                Отмена
              </button>
              <button type="submit" className="btn primary" disabled={!!error || !!loginError || saving} aria-busy={saving}>
                {saving && <span className="spin" aria-hidden />}
                {saving ? 'Сохраняем…' : 'Сохранить'}
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>,
    document.body,
  );
}
