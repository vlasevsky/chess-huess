'use client';

import type { AvatarId } from '@chess/contract';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AVATARS, NAME_MAX, nameError, nameLength } from '@/features/profile/profile';
import { useProfile } from '@/features/profile/profileStore';
import { syncProfile } from '@/features/profile/sync';
import { useSettings } from '@/features/settings/settingsStore';
import { CheckIcon, CloseIcon } from '@/components/ui/icons';
import { Avatar } from './Avatar';
import { trapFocus } from '@/components/ui/focusTrap';

/**
 * Модалка профиля и настроек (docs/design/profile.md): аватарка, ник, «доступные ходы», «автоферзь»,
 * «предходы» (CHE-62).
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
  const [ruNotation, setRuNotation] = useState(settings.notation === 'ru');
  const [showCoords, setShowCoords] = useState(settings.showCoords);
  const [classicPieces, setClassicPieces] = useState(settings.pieceSet === 'cburnett');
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
    useSettings.getState().setSettings({
      showMoves,
      autoQueen,
      premoves,
      notation: ruNotation ? 'ru' : 'figurine',
      showCoords,
      pieceSet: classicPieces ? 'cburnett' : 'master-hall',
    });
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
            save();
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
                    <b>Буквы: Кf3</b>
                    <small>Показывать русские буквы фигур вместо значков ♘f3.</small>
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    className="switch"
                    aria-label="Буквы: Кf3"
                    checked={ruNotation}
                    onChange={(e) => setRuNotation(e.target.checked)}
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
                <label className="toggle">
                  <span>
                    <b>Классические фигуры</b>
                    <small>Плоский набор cburnett вместо 2.5D-фигур «Зала Мастера».</small>
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    className="switch"
                    aria-label="Классические фигуры"
                    checked={classicPieces}
                    onChange={(e) => setClassicPieces(e.target.checked)}
                  />
                </label>
              </div>
            </fieldset>
          </div>

          <footer className="modal-foot">
            <span className="note">Хранится на этом устройстве.</span>
            <div className="row">
              <button type="button" className="btn" onClick={onClose}>
                Отмена
              </button>
              <button type="submit" className="btn primary" disabled={!!error}>
                Сохранить
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>,
    document.body,
  );
}
