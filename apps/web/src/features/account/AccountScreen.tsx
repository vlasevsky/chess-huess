'use client';

import type { FriendRequestPolicy, HistoryVisibility, Profile } from '@chess/contract';
import Link from 'next/link';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { GameBoard } from '@/components/board/GameBoard';
import { useBoardStore } from '@/components/board/game/boardStore';
import { useAction } from '@/components/friends/useAction';
import { AppShell, PanelBody, PanelFoot } from '@/components/layout/AppShell';
import { Avatar } from '@/components/profile/Avatar';
import { useIsClient } from '@/components/profile/GuestBadge';
import { PlayerCard } from '@/components/profile/PlayerCard';
import { ProfileTabs } from '@/components/profile/ProfileTabs';
import { AlertIcon, BackIcon, CheckIcon } from '@/components/ui/icons';
import { TextField } from '@/components/ui/TextField';
import { friendError } from '@/features/friends/errors';
import { useFriends } from '@/features/friends/friendStore';
import { deleteAccount, useAccountLocked } from './account';
import { useAccountDialog } from './accountDialog';
import { accountError } from './errors';
import { usePrivacy } from './usePrivacy';
import { useSession } from './useSession';

/** /profile/account — приватность, заблокированные игроки и удаление аккаунта. */
export function AccountScreen() {
  const session = useSession();
  const client = useIsClient();
  const [view, setView] = useState<'main' | 'delete' | 'deleted'>('main');

  useEffect(() => {
    const board = useBoardStore.getState();
    board.setOnSquare(null);
    board.loadMoves([]);
  }, []);

  let panel: ReactNode;
  if (view === 'deleted') panel = <Deleted />;
  else if (view === 'delete' && session.status === 'account') {
    panel = <DeleteAccount profile={session.profile} onBack={() => setView('main')} onDone={() => setView('deleted')} />;
  } else {
    panel = (
      <>
        <PanelBody>
          <ProfileTabs current="account" />
          <PlayerCard />
          {client && session.status === 'account' && (
            <>
              <Privacy key={session.profile.id} />
              <Blocked />
              <DangerZone onDelete={() => setView('delete')} />
            </>
          )}
          {client && session.status !== 'account' && <NeedAccount expired={session.status === 'expired'} />}
        </PanelBody>
        <PanelFoot>
          <Link className="btn primary block" href="/">
            Играть
          </Link>
        </PanelFoot>
      </>
    );
  }
  return <AppShell boardRole="decor" board={<GameBoard orientation="w" />} panelLabel="Аккаунт" panel={panel} />;
}

function NeedAccount({ expired }: { expired: boolean }) {
  return (
    <div className="acc-card">
      <div>
        <b>{expired ? 'Сессия закончилась' : 'Вы играете гостем'}</b>
        <p>
          {expired
            ? 'Войдите снова, чтобы открыть настройки аккаунта.'
            : 'С аккаунтом здесь появятся настройки приватности: кто видит ваши партии и кто может звать в друзья.'}
        </p>
      </div>
      <button
        type="button"
        className="btn acc-main"
        onClick={() => useAccountDialog.getState().openAuth(expired ? 'login' : 'register')}
      >
        {expired ? 'Войти снова' : 'Создать аккаунт'}
      </button>
    </div>
  );
}

const HISTORY: { id: HistoryVisibility; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'friends', label: 'Друзья' },
  { id: 'nobody', label: 'Никто' },
];
const REQUESTS: { id: FriendRequestPolicy; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'nobody', label: 'Никто' },
];

function Privacy() {
  const { settings, failed, saving, note, load, change } = usePrivacy();
  if (failed) {
    return (
      <div className="notice" role="alert">
        <AlertIcon />
        <div>
          <b>Не удалось загрузить приватность</b>
          <p>Проверьте интернет и попробуйте ещё раз.</p>
          <div className="row">
            <button type="button" className="btn" onClick={() => void load()}>
              Повторить
            </button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <>
      <Choice
        label="Кто видит мои партии и счёт"
        options={HISTORY}
        value={settings?.history}
        disabled={!settings || saving}
        onChange={(history) => void change({ history })}
      />
      <Choice
        label="Кто может звать меня в друзья"
        options={REQUESTS}
        value={settings?.friendRequests}
        disabled={!settings || saving}
        onChange={(friendRequests) => void change({ friendRequests })}
      />
      <p className={note?.error ? 'err priv-note' : 'hint-text priv-note'} role="status">
        {note ? (
          <>
            {!note.error && <CheckIcon size={14} />} {note.text}
          </>
        ) : (
          'Соперник видит вашу общую партию при любых настройках.'
        )}
      </p>
    </>
  );
}

function Choice<T extends string>({
  label,
  options,
  value,
  disabled,
  onChange,
}: {
  label: string;
  options: { id: T; label: string }[];
  value: T | undefined;
  disabled: boolean;
  onChange: (v: T) => void;
}) {
  const id = useId();
  return (
    <div className="group">
      <h2 className="label" id={id}>
        {label}
      </h2>
      <div
        className={`segment${options.length === 2 ? ' two' : ''}`}
        role="radiogroup"
        aria-labelledby={id}
        aria-busy={value === undefined}
      >
        {options.map((o) => (
          <label key={o.id} className={value === o.id ? 'on' : ''}>
            <input
              type="radio"
              name={id}
              checked={value === o.id}
              // Не `disabled`: иначе фокус клавиатуры слетит на каждом сохранении.
              aria-disabled={disabled}
              onChange={() => !disabled && onChange(o.id)}
            />
            {o.label}
          </label>
        ))}
      </div>
    </div>
  );
}

function Blocked() {
  const blocked = useFriends((s) => s.data.blocked);
  const ready = useFriends((s) => s.status === 'ready');
  const { busy, error, run } = useAction(friendError);
  if (!ready) return null;
  return (
    <section className="group">
      <h2 className="label">Заблокированные</h2>
      {blocked.length === 0 ? (
        <p className="hint-text">Никого. Заблокировать игрока можно на его странице.</p>
      ) : (
        <ul className="hist-list">
          {blocked.map((p) => (
            <li key={p.id} className="fr-row" data-testid="blocked-row">
              <span className="fr-who">
                <Avatar id={p.avatar} size={44} />
                <span className="hist-main">
                  <b>{p.displayName}</b>
                  <small>@{p.username}</small>
                </span>
              </span>
              <div className="fr-acts">
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  aria-label={`Разблокировать: ${p.displayName}`}
                  onClick={() => void run(() => useFriends.getState().act(p.id, 'unblock'))}
                >
                  Разблокировать
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function DangerZone({ onDelete }: { onDelete: () => void }) {
  const locked = useAccountLocked();
  return (
    <section className="group">
      <h2 className="label">Удаление аккаунта</h2>
      <div className="acc-row">
        <span className="hint-text">
          {locked ? 'Удалить аккаунт можно после онлайн-партии.' : 'Сразу и навсегда. Перед этим спросим ещё раз.'}
        </span>
        <button type="button" className="btn danger" disabled={locked} onClick={onDelete}>
          Удалить…
        </button>
      </div>
    </section>
  );
}

/** Отдельный шаг с вводом своего имени: случайным кликом аккаунт не удалить. */
function DeleteAccount({ profile, onBack, onDone }: { profile: Profile; onBack: () => void; onDone: () => void }) {
  const [typed, setTyped] = useState('');
  const locked = useAccountLocked();
  const { busy, error, run } = useAction(accountError);
  const match = typed.trim().replace(/^@/, '').toLowerCase() === profile.username.toLowerCase();
  const submit = async () => {
    if (!match || busy || locked) return;
    // onDone до смены сессии не вызвать: экран удаления живёт, пока игрок в аккаунте.
    await run(async () => {
      await deleteAccount(onDone);
    });
  };
  return (
    <form
      className="panel-form"
      aria-label="Удаление аккаунта"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <PanelBody>
        <button type="button" className="back" onClick={onBack}>
          <BackIcon />
          Назад
        </button>
        <h1 className="h2">Удалить аккаунт?</h1>
        <div className="del-list">
          <div>
            <b>Сотрутся навсегда</b>
            <ul>
              <li>почта, пароль и вход через Google</li>
              <li>ник, имя для друзей, друзья и заявки</li>
              <li>счёт и партии против ИИ</li>
            </ul>
          </div>
          <div>
            <b>Останутся у соперников</b>
            <ul>
              <li>ваши онлайн-партии, но с подписью «Удалённый игрок»</li>
            </ul>
          </div>
          <p>Незаконченные онлайн-партии будут считаться сданными. Вернуть аккаунт нельзя.</p>
        </div>
        <TextField
          label="Для удаления введите своё имя"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="done"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          hint={
            <>
              Ваше имя для друзей: <b>{profile.username}</b>
            </>
          }
        />
        {error && (
          <div className="notice" role="alert">
            <AlertIcon />
            <div>
              <b>Аккаунт не удалён</b>
              <p>{error}</p>
            </div>
          </div>
        )}
      </PanelBody>
      <PanelFoot>
        <button type="submit" className="btn danger block" disabled={!match || busy || locked} aria-busy={busy}>
          {busy && <span className="spin" aria-hidden />}
          {busy ? 'Удаляем…' : 'Удалить навсегда'}
        </button>
        <button type="button" className="btn block" disabled={busy} onClick={onBack}>
          Оставить аккаунт
        </button>
      </PanelFoot>
    </form>
  );
}

function Deleted() {
  return (
    <>
      <PanelBody>
        <h1 className="h2">Аккаунт удалён</h1>
        <p className="hint-text" role="status">
          Теперь вы играете гостем. Настройки игры и баланс мозгов остались в этом браузере.
        </p>
      </PanelBody>
      <PanelFoot>
        <Link className="btn primary block" href="/">
          Играть
        </Link>
      </PanelFoot>
    </>
  );
}
