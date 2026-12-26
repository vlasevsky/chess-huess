'use client';

import { playerPath, type PlayerInfo } from '@chess/contract';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { GameBoard } from '@/components/board/GameBoard';
import { useBoardStore } from '@/components/board/game/boardStore';
import { RelationActions } from '@/components/friends/RelationActions';
import { AppShell, PanelBody, PanelFoot } from '@/components/layout/AppShell';
import { Avatar } from '@/components/profile/Avatar';
import { useIsClient } from '@/components/profile/GuestBadge';
import { ProfileTabs } from '@/components/profile/ProfileTabs';
import { AlertIcon, CheckIcon, CopyIcon } from '@/components/ui/icons';
import { StateArt } from '@/components/ui/StateArt';
import { TextField } from '@/components/ui/TextField';
import { useAccountDialog } from '@/features/account/accountDialog';
import { useSession } from '@/features/account/useSession';
import { ChallengeSetup, OnlineStatus } from './ChallengeSetup';
import { relationOf, useFriends } from './friendStore';
import { useSearch } from './useSearch';

/** /friends — друзья, заявки, поиск и ссылка «добавь меня». */
export function FriendsScreen() {
  const session = useSession();
  const client = useIsClient();
  const [target, setTarget] = useState<PlayerInfo | null>(null);

  useEffect(() => {
    const board = useBoardStore.getState();
    board.setOnSquare(null);
    board.loadMoves([]);
  }, []);

  let panel: ReactNode;
  if (target && session.status === 'account') panel = <ChallengeSetup player={target} onBack={() => setTarget(null)} />;
  else if (!client || session.status === 'account') panel = <FriendsPanel onPlay={setTarget} />;
  else panel = <NeedAccount expired={session.status === 'expired'} />;

  return <AppShell boardRole="decor" board={<GameBoard orientation="w" />} panelLabel="Друзья" panel={panel} />;
}

function NeedAccount({ expired }: { expired: boolean }) {
  const { openAuth } = useAccountDialog.getState();
  return (
    <>
      <PanelBody>
        <ProfileTabs current="friends" />
        <h1 className="h2">Друзья</h1>
        <div className="acc-card">
          <div>
            <b>{expired ? 'Сессия закончилась' : 'Друзья есть у игроков с аккаунтом'}</b>
            <p>
              {expired
                ? 'Войдите снова, чтобы увидеть друзей.'
                : 'Создайте аккаунт: находите друзей по имени, смотрите, кто в сети, и зовите на партию в один клик.'}
            </p>
          </div>
          <button type="button" className="btn acc-main" onClick={() => openAuth(expired ? 'login' : 'register')}>
            {expired ? 'Войти снова' : 'Создать аккаунт'}
          </button>
          {!expired && (
            <p className="fr-login">
              Уже есть?{' '}
              <button type="button" className="link-btn" onClick={() => openAuth('login')}>
                Войти
              </button>
            </p>
          )}
        </div>
      </PanelBody>
      <PanelFoot>
        <Link className="btn primary block" href="/play">
          Сыграть по ссылке
        </Link>
      </PanelFoot>
    </>
  );
}

function FriendsPanel({ onPlay }: { onPlay: (p: PlayerInfo) => void }) {
  const [query, setQuery] = useState('');
  const search = useSearch(query);
  const status = useFriends((s) => s.status);
  const data = useFriends((s) => s.data);
  const hint =
    search.status === 'invalid'
      ? 'Только латинские буквы, цифры и _, до 20 символов.'
      : search.status === 'short'
        ? 'Введите хотя бы 3 символа.'
        : 'Имя для друзей, например player_42.';
  return (
    <>
      <PanelBody>
        <ProfileTabs current="friends" />
        <h1 className="h2">Друзья</h1>
        <TextField
          label="Найти игрока"
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={21}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          hint={hint}
        />
        {search.status === 'loading' || search.status === 'ready' || search.status === 'error' ? (
          <Section title="Нашлись">
            {search.items.map(({ player }) => (
              <PlayerRow key={player.id} player={player} onPlay={onPlay} />
            ))}
            {search.status === 'loading' && search.items.length === 0 && <RowSkeleton n={2} label="Ищем игроков" />}
            {search.status === 'ready' && search.items.length === 0 && (
              <li className="empty-card" role="status">
                <b>Никого не нашли</b>
                <p>Проверьте имя или отправьте другу свою ссылку.</p>
              </li>
            )}
            {search.error && (
              <li className="err" role="alert">
                {search.error}
              </li>
            )}
          </Section>
        ) : (
          <>
            {data.incoming.length > 0 && (
              <Section title="Хотят дружить">
                {data.incoming.map((r) => (
                  <PlayerRow key={r.player.id} player={r.player} onPlay={onPlay} />
                ))}
              </Section>
            )}
            <Section title={data.friends.length > 0 ? `Мои друзья: ${data.friends.length}` : 'Мои друзья'}>
              {data.friends.map((f) => (
                <PlayerRow key={f.player.id} player={f.player} online={f.online} onPlay={onPlay} />
              ))}
              {status !== 'ready' && status !== 'error' && <RowSkeleton n={3} label="Загружаем друзей" />}
              {status === 'error' && <LoadError />}
              {status === 'ready' && data.friends.length === 0 && (
                data.incoming.length > 0 ? (
                  <li className="empty-card">
                    <b>Пока никого</b>
                    <p>Примите заявку выше или найдите друга по имени.</p>
                  </li>
                ) : (
                  <NoFriends />
                )
              )}
            </Section>
            {data.outgoing.length > 0 && (
              <Section title="Ждут ответа">
                {data.outgoing.map((r) => (
                  <PlayerRow key={r.player.id} player={r.player} onPlay={onPlay} />
                ))}
              </Section>
            )}
          </>
        )}
      </PanelBody>
      <PanelFoot>
        <MyLink />
      </PanelFoot>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="group">
      <h2 className="label">{title}</h2>
      <ul className="hist-list">{children}</ul>
    </section>
  );
}

function PlayerRow({
  player,
  online,
  onPlay,
}: {
  player: PlayerInfo;
  online?: boolean;
  onPlay: (p: PlayerInfo) => void;
}) {
  const asks = useFriends((s) => relationOf(s, player.id) === 'incoming');
  return (
    <li className={`fr-row${asks ? ' ask' : ''}`} data-testid="player-row">
      <Link className="fr-who" href={playerPath(player.id)}>
        <Avatar id={player.avatar} size={44} />
        <span className="hist-main">
          <b>{player.displayName}</b>
          <small>{online === undefined ? `@${player.username}` : <OnlineStatus online={online} />}</small>
        </span>
      </Link>
      <RelationActions player={player} onPlay={() => onPlay(player)} />
    </li>
  );
}

function LoadError() {
  return (
    <li className="notice" role="alert">
      <AlertIcon />
      <div>
        <b>Не удалось загрузить друзей</b>
        <p>Проверьте интернет. Попробуем ещё раз сами.</p>
        <div className="row">
          <button type="button" className="btn" onClick={() => void useFriends.getState().refresh()}>
            Повторить
          </button>
        </div>
      </div>
    </li>
  );
}

function RowSkeleton({ n, label }: { n: number; label: string }) {
  return (
    <li role="status" aria-label={label} className="fr-skels">
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className="fr-row hist-skel" aria-hidden>
          <span className="hist-main">
            <span className="skel" />
            <span className="skel" />
          </span>
        </span>
      ))}
    </li>
  );
}

/** Друзей нет: одно действие — отправить свою ссылку «добавь меня». */
function NoFriends() {
  const { link, copied, copy } = useMyLink();
  const invite = async () => {
    if (!navigator.share) return copy();
    try {
      await navigator.share({ title: 'Добавь меня в друзья', url: link });
    } catch (e) {
      // Меню закрыли — это не ошибка. Не открылось — копируем.
      if (!(e instanceof DOMException && e.name === 'AbortError')) await copy();
    }
  };
  return (
    <li className="empty-card with-art">
      <StateArt name="friends" />
      <b>Пока никого</b>
      <p>Отправьте другу свою ссылку или найдите его по имени.</p>
      <button type="button" className="btn primary block" disabled={!link} onClick={() => void invite()}>
        {copied ? 'Ссылка скопирована' : 'Пригласить друга'}
      </button>
      <span className="visually-hidden" aria-live="polite">
        {copied ? 'Ссылка скопирована' : ''}
      </span>
    </li>
  );
}

const COPIED_MS = 2000;

/** Ссылка «добавь меня» ведёт на мою страницу игрока. */
function useMyLink() {
  const session = useSession();
  const [copied, setCopied] = useState(false);
  const id = session.status === 'account' ? session.profile.id : null;
  const link = id ? window.location.origin + playerPath(id) : '';
  const copy = async () => {
    try {
      await navigator.clipboard?.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), COPIED_MS);
    } catch {
      // Нет доступа к буферу — выделяем ссылку в поле: её можно скопировать вручную.
      document.getElementById('my-link')?.focus();
    }
  };
  return { link, copied, copy };
}

function MyLink() {
  const { link, copied, copy } = useMyLink();
  return (
    <div className="group">
      <label className="label" htmlFor="my-link">
        Ссылка «добавь меня»
      </label>
      <div className="field link">
        <input id="my-link" readOnly value={link} title={link} onFocus={(e) => e.currentTarget.select()} />
        <button type="button" className={`btn gold${copied ? ' done' : ''}`} disabled={!link} onClick={() => void copy()}>
          {copied ? <CheckIcon /> : <CopyIcon />}
          {copied ? 'Скопировано' : 'Скопировать'}
        </button>
      </div>
      <span className="visually-hidden" aria-live="polite">
        {copied ? 'Ссылка скопирована' : ''}
      </span>
    </div>
  );
}
