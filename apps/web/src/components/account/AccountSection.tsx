'use client';

import type { Profile } from '@chess/contract';
import Link from 'next/link';
import { useState } from 'react';
import { CheckIcon } from '@/components/ui/icons';
import { logout, useAccountLocked } from '@/features/account/account';
import { useAccountDialog } from '@/features/account/accountDialog';
import { accountError } from '@/features/account/errors';
import { googleEnabled } from '@/features/account/google';
import { useSession } from '@/features/account/useSession';
import { api } from '@/features/online/api';
import { GoogleButton } from './GoogleButton';

/** Раздел «Аккаунт» в модалке профиля: гостя зовёт войти, игроку показывает почту, способы входа и выход. */
export function AccountSection({ onClose }: { onClose: () => void }) {
  const session = useSession();
  const locked = useAccountLocked();
  const { openAuth } = useAccountDialog.getState();
  const leave = () => {
    logout();
    onClose();
  };

  return (
    <section className="group" aria-label="Аккаунт">
      <h3 className="label">Аккаунт</h3>
      {session.status === 'account' ? (
        <div className="acc-card">
          <SignInMethods profile={session.profile} />
          <div className="acc-row">
            <span className="hint-text">{locked ? 'Выйти можно после онлайн-партии.' : 'Партии останутся в аккаунте.'}</span>
            <button type="button" className="btn danger" disabled={locked} onClick={leave}>
              Выйти
            </button>
          </div>
          <Link className="link-btn acc-more" href="/profile/account" onClick={onClose}>
            Приватность и удаление аккаунта
          </Link>
        </div>
      ) : (
        <div className="acc-card">
          <div>
            <b>{session.status === 'expired' ? 'Сессия закончилась' : 'Вы играете гостем'}</b>
            <p>
              {session.status === 'expired'
                ? 'Войдите снова, чтобы вернуться в свой аккаунт.'
                : 'С аккаунтом ник и онлайн-партии не потеряются и будут на любом устройстве.'}
            </p>
          </div>
          <div className="row">
            <button type="button" className="btn acc-main" onClick={() => openAuth(session.status === 'expired' ? 'login' : 'register')}>
              {session.status === 'expired' ? 'Войти снова' : 'Создать аккаунт'}
            </button>
            {session.status === 'expired' ? (
              <button type="button" className="btn" onClick={leave}>
                Играть гостем
              </button>
            ) : (
              <button type="button" className="btn" onClick={() => openAuth('login')}>
                Войти
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

/** Почта и способы входа; Google можно привязать к аккаунту с паролем. */
function SignInMethods({ profile }: { profile: Profile }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const link = async (idToken: string) => {
    setBusy(true);
    setError(null);
    try {
      await api.linkGoogle(idToken);
    } catch (e) {
      setError(accountError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <dl className="acc-facts">
        <div>
          <dt>Почта</dt>
          <dd>{profile.email}</dd>
        </div>
        <div>
          <dt>Вход</dt>
          <dd>
            {profile.hasPassword && (
              <span className="acc-way">
                <CheckIcon size={14} /> Пароль
              </span>
            )}
            {profile.hasGoogle && (
              <span className="acc-way">
                <CheckIcon size={14} /> Google
              </span>
            )}
          </dd>
        </div>
      </dl>
      {!profile.hasGoogle && googleEnabled && (
        <div className="acc-google">
          <p>Привяжите Google: войдёте, даже если забудете пароль.</p>
          {busy ? <span className="hint-text">Привязываем…</span> : <GoogleButton onToken={(t) => void link(t)} />}
        </div>
      )}
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
