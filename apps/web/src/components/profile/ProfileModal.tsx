'use client';

import { useId, useState } from 'react';
import { cleanName, NAME_MAX, nameError, nameLength, serverAvatar } from '@/features/profile/profile';
import { useProfile } from '@/features/profile/profileStore';
import { syncProfile } from '@/features/profile/sync';
import { useSettings } from '@/features/settings/settingsStore';
import { AccountSection } from '@/components/account/AccountSection';
import { TextField } from '@/components/ui/TextField';
import { AlertIcon, CheckIcon } from '@/components/ui/icons';
import { Modal, ModalHead, ModalTitle } from '@/components/ui/Modal';
import { saveAccount } from '@/features/account/account';
import { accountError } from '@/features/account/errors';
import { useSession } from '@/features/account/useSession';
import { usernameError, USERNAME_MAX } from '@/features/account/validate';
import { errorCode } from '@/features/online/api';
import { MonsterPicker } from './MonsterPicker';

/**
 * Модалка профиля и настроек (docs/design/profile.md): аватарка, ник, аккаунт, «доступные ходы», «автоферзь»,
 * «предходы» (CHE-62).
 * Правки живут в черновике и применяются только по «Сохранить»; Esc и клик мимо — отмена.
 */
export function ProfileModal({ welcome = false, onClose }: { welcome?: boolean; onClose: () => void }) {
  const profile = useProfile.getState();
  const settings = useSettings.getState();
  const [name, setName] = useState(profile.displayName);
  const [avatar, setAvatar] = useState(profile.avatar);
  const [showMoves, setShowMoves] = useState(settings.showMoves);
  const [autoQueen, setAutoQueen] = useState(settings.autoQueen);
  const [premoves, setPremoves] = useState(settings.premoves);
  const [showCoords, setShowCoords] = useState(settings.showCoords);
  const [reduceMotion, setReduceMotion] = useState(settings.reduceMotion);
  const premovesHintId = useId();
  const error = nameError(name);
  const session = useSession();
  const account = session.status === 'account' ? session.profile : null;
  const [username, setUsername] = useState(account?.username ?? '');
  const [takenName, setTakenName] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const loginError = !account ? null : username === takenName ? 'Это имя уже занято.' : usernameError(username);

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
          ...(serverAvatar(avatar) !== account.avatar ? { avatar: serverAvatar(avatar) } : {}),
          ...(nick !== account.username ? { username: nick } : {}),
        });
      } catch (e) {
        setSaving(false);
        if (errorCode(e) === 'username_taken') setTakenName(username);
        else setFailure(accountError(e));
        return;
      }
      // Какой именно монстр выбран, сервер может не знать: номер храним и на устройстве.
      useProfile.getState().setProfile({ displayName, avatar });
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
      reduceMotion,
    });
    onClose();
  };

  return (
    <Modal className="modal profile-modal" onClose={onClose}>
      <ModalHead>
        <ModalTitle>Профиль и настройки</ModalTitle>
      </ModalHead>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="modal-body">
          {welcome && account && (
            <p className="acc-welcome" role="status">
              <CheckIcon size={18} /> Аккаунт создан. Проверьте ник и имя для друзей.
            </p>
          )}
          <MonsterPicker value={avatar} onChange={setAvatar} />

          <TextField
            label="Ник"
            autoComplete="nickname"
            spellCheck={false}
            enterKeyHint="done"
            maxLength={24}
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={error}
            hint={`Его видят соперники на плашке. От 1 до ${NAME_MAX} символов.`}
            after={
              <span className="count" aria-hidden>
                {nameLength(name.trim())}/{NAME_MAX}
              </span>
            }
          />

          {account && (
            <TextField
              label="Имя для друзей"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="done"
              maxLength={USERNAME_MAX}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              error={loginError}
              hint="По нему вас найдут. Латинские буквы, цифры и _."
            />
          )}

          <AccountSection onClose={onClose} />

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
              <label className="toggle">
                <span>
                  <b>Уменьшить анимации</b>
                  <small>Без перелёта фигур, тряски и частиц. Звук не меняется.</small>
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  className="switch"
                  aria-label="Уменьшить анимации"
                  checked={reduceMotion}
                  onChange={(e) => setReduceMotion(e.target.checked)}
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
              Сохранить
            </button>
          </div>
        </footer>
      </form>
    </Modal>
  );
}
