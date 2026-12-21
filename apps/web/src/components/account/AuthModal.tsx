'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Avatar } from '@/components/profile/Avatar';
import { AlertIcon, CloseIcon } from '@/components/ui/icons';
import { trapFocus } from '@/components/ui/focusTrap';
import { TextField } from '@/components/ui/TextField';
import { login, register, signInWithGoogle, useAccountLocked } from '@/features/account/account';
import type { AuthMode } from '@/features/account/accountDialog';
import { accountError } from '@/features/account/errors';
import { googleEnabled } from '@/features/account/google';
import { useSession } from '@/features/account/useSession';
import { emailError, newPasswordError, usernameError, USERNAME_MAX } from '@/features/account/validate';
import { errorCode } from '@/features/online/api';
import { useProfile } from '@/features/profile/profileStore';
import { GoogleButton } from './GoogleButton';

type Field = 'email' | 'password' | 'username';

/** Вход и регистрация (docs/design/profile.md, «Аккаунт»): сначала Google, ниже почта с паролем. */
export function AuthModal({
  initialMode,
  onClose,
  onDone,
}: {
  initialMode: AuthMode;
  onClose: () => void;
  /** `created` — аккаунт создан сейчас, а не вход в существующий. */
  onDone: (created: boolean) => void;
}) {
  const [mode, setMode] = useState(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [shown, setShown] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Field, string | null>>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const locked = useAccountLocked();
  const status = useSession().status;
  const avatar = useProfile((s) => s.avatar);
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const alive = useRef(true);
  const creating = mode === 'register';

  useEffect(() => {
    alive.current = true;
    const back = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    return () => {
      alive.current = false;
      back?.focus?.();
    };
  }, []);

  const switchTo = (next: AuthMode) => {
    setMode(next);
    setErrors({});
    setFailure(null);
  };

  const showFieldErrors = (found: Partial<Record<Field, string | null>>) => {
    setErrors(found);
    const first = (['email', 'password', 'username'] as const).find((f) => found[f]);
    if (first) dialogRef.current?.querySelector<HTMLInputElement>(`input[name="${first}"]`)?.focus();
    return !!first;
  };

  const run = async (action: () => Promise<boolean>, onError: (e: unknown) => void) => {
    if (busy || locked) return;
    setBusy(true);
    setFailure(null);
    try {
      const created = await action();
      if (alive.current) onDone(created);
    } catch (e) {
      if (!alive.current) return;
      setBusy(false);
      onError(e);
    }
  };

  const submit = () => {
    const found = creating
      ? { email: emailError(email), password: newPasswordError(password), username: usernameError(username) }
      : { email: emailError(email), password: password ? null : 'Введите пароль' };
    if (showFieldErrors(found)) return;
    void run(
      async () => {
        const req = { email: email.trim(), password };
        await (creating ? register({ ...req, username: username.trim() }) : login(req));
        return creating;
      },
      (e) => {
        const code = errorCode(e);
        if (code === 'email_taken') showFieldErrors({ email: accountError(e) });
        else if (code === 'username_taken') showFieldErrors({ username: accountError(e) });
        else setFailure(accountError(e));
      },
    );
  };

  const google = (idToken: string) =>
    void run(
      () => signInWithGoogle(idToken),
      (e) => {
        if (errorCode(e) !== 'email_taken') return setFailure(accountError(e));
        switchTo('login');
        setFailure('На почту этого Google уже есть аккаунт с паролем. Войдите по паролю, а Google привяжите в профиле.');
      },
    );

  const close = () => {
    if (!busy) onClose();
  };

  return createPortal(
    <div className="scrim modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="modal auth-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            close();
          }
          if (e.key === 'Tab') trapFocus(e, dialogRef.current);
        }}
      >
        <header className="modal-head">
          <div className="auth-title">
            <Avatar id={avatar} size={44} />
            <h2 className="h2" id={titleId}>
              {creating ? 'Создать аккаунт' : 'Войти'}
            </h2>
          </div>
          <button type="button" className="x" aria-label="Закрыть" onClick={close}>
            <CloseIcon />
          </button>
        </header>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="modal-body">
            {status === 'expired' && !failure && <p className="hint-text">Сессия закончилась. Войдите снова, чтобы вернуться в свой аккаунт.</p>}
            {(failure || locked) && (
              <div className="notice" role="alert">
                <AlertIcon />
                <div>
                  <p>{locked ? 'Сначала доиграйте или отмените онлайн-партию.' : failure}</p>
                </div>
              </div>
            )}
            {googleEnabled && !locked && (
              <>
                <GoogleButton onToken={google} />
                <p className="or">или по почте</p>
              </>
            )}
            <TextField
              label="Почта"
              type="email"
              name="email"
              autoComplete={creating ? 'email' : 'username'}
              inputMode="email"
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={errors.email}
            />
            <TextField
              label="Пароль"
              type={shown ? 'text' : 'password'}
              name="password"
              autoComplete={creating ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={errors.password}
              hint={creating ? 'Не короче 8 символов. Сохраните его: восстановить пароль пока нельзя.' : undefined}
              after={
                <button type="button" className="field-act" aria-pressed={shown} onClick={() => setShown(!shown)}>
                  {shown ? 'Скрыть' : 'Показать'}
                </button>
              }
            />
            {creating && (
              <TextField
                label="Имя для друзей"
                name="username"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={USERNAME_MAX}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                error={errors.username}
                hint="По нему вас найдут. Латинские буквы, цифры и _."
              />
            )}
            {status === 'guest' && (
              <p className="hint-text">
                {creating
                  ? 'Ник, аватарка и онлайн-партии гостя перейдут в новый аккаунт.'
                  : 'Онлайн-партии, сыгранные гостем, в этот аккаунт не перейдут.'}
              </p>
            )}
          </div>
          <footer className="modal-foot auth-foot">
            <button type="submit" className="btn primary block" disabled={busy || locked} aria-busy={busy}>
              {busy && <span className="spin" aria-hidden />}
              {creating ? (busy ? 'Создаём…' : 'Создать аккаунт') : busy ? 'Входим…' : 'Войти'}
            </button>
            <p className="auth-switch">
              {creating ? 'Уже есть аккаунт?' : 'Ещё нет аккаунта?'}{' '}
              <button type="button" className="link-btn" disabled={busy} onClick={() => switchTo(creating ? 'login' : 'register')}>
                {creating ? 'Войти' : 'Создать'}
              </button>
            </p>
          </footer>
        </form>
      </div>
    </div>,
    document.body,
  );
}
