'use client';

import { invitePath, type Color, type PlayerInfo, type PresenceStatus } from '@chess/contract';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { SceneLoader } from '@/components/scene/SceneLoader';
import { useSceneStore } from '@/components/scene/game/sceneStore';
import { SettingsButton } from '@/components/profile/GuestBadge';
import { Avatar } from '@/components/profile/Avatar';
import { useProfile } from '@/features/profile/profileStore';
import { DrawOfferNotice, OfferDrawButton, ResignButton } from '@/components/game/GameActions';
import { choosePromotion } from '@/features/game/promotion';
import { clickSquare, EMPTY_INPUT } from './moveInput';
import { myColor, rulesFor, useOnlineStore } from './onlineStore';
import { subscribeGame } from './socket';
import { colorName, ERRORS, resultText } from './texts';

/** Экран онлайн-партии: приглашение, игра, итог. Маршрут /play/{id}?code=… */
export function OnlineGame({ gameId, code }: { gameId: string; code: string | null }) {
  const phase = useOnlineStore((s) => s.phase);
  const game = useOnlineStore((s) => s.game);
  const me = useOnlineStore((s) => s.me);
  const color = myColor(game, me);
  const participant = color !== null;

  useEffect(() => {
    void useOnlineStore.getState().open(gameId, code);
    return () => useOnlineStore.getState().reset();
  }, [gameId, code]);

  // Сокет — только участнику.
  useEffect(() => {
    if (!participant) return;
    const s = useOnlineStore.getState();
    return subscribeGame(gameId, { onEvent: s.handleEvent, onStatus: s.setSocket, onConnected: s.resync });
  }, [gameId, participant]);

  useSceneSync();

  return (
    <section className="scene" aria-label="3D-сцена">
      {/* Наблюдатель смотрит за белых; игрок — со своей стороны (за чёрных доска развёрнута). */}
      <SceneLoader mode="play" orientation={color ?? 'w'} />
      <div className="play-overlay">
        {phase === 'loading' && <Card title="Расставляем фигуры…" />}
        {phase === 'error' && <ErrorCard />}
        {phase === 'invite' && <InviteCard />}
        {phase === 'waiting' && <WaitingCard />}
        {(phase === 'playing' || phase === 'over') && game && <GameHud color={color} />}
      </div>
    </section>
  );
}

/** Позиция сцены следует за ходами партии; ввод хода — через onSquare. */
function useSceneSync() {
  const moves = useOnlineStore((s) => s.moves);
  const phase = useOnlineStore((s) => s.phase);

  useEffect(() => {
    const scene = useSceneStore.getState();
    const target = moves.map((m) => [m.uci, m.san] as const);
    if (target.length === scene.ply + 1) scene.playMove(target.at(-1)!);
    else if (target.length !== scene.ply) scene.loadMoves(target);
  }, [moves]);

  useEffect(() => {
    const scene = useSceneStore.getState();
    scene.loadMoves([]);
    return () => {
      scene.setOnSquare(null);
      scene.setInput(EMPTY_INPUT);
      scene.reset();
    };
  }, []);

  useEffect(() => {
    const scene = useSceneStore.getState();
    scene.setOnSquare(phase === 'playing' ? onSquare : null);
    // Партия закончилась (сдача, ничья) — открытое меню превращения закрываем.
    if (phase !== 'playing' && scene.promotion) scene.answerPromotion(null);
  }, [phase]);
}

function onSquare(square: string) {
  const { game, moves, me, move, sending } = useOnlineStore.getState();
  if (!game || sending) return;
  const scene = useSceneStore.getState();
  const color = myColor(game, me);
  const r = clickSquare(rulesFor(game, moves), color, scene.input, square);
  scene.setInput(r.input);
  if (r.kind === 'move') void move(r.uci);
  if (r.kind === 'promote' && color) void promote(r.from, r.to, color);
}

/** Превращение: меню над клеткой (или автоферзь). Отмена снимает выделение, ход не отправляется. */
async function promote(from: string, to: string, color: Color) {
  const piece = await choosePromotion({ from, to, color });
  useSceneStore.getState().setInput(EMPTY_INPUT);
  if (piece && useOnlineStore.getState().phase === 'playing') void useOnlineStore.getState().move(from + to + piece);
}

function Card({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="play-card" role="dialog" aria-label={title}>
      <h2>{title}</h2>
      {children}
    </div>
  );
}

function ErrorCard() {
  const error = useOnlineStore((s) => s.error) ?? 'network';
  return (
    <Card title="Не получилось">
      <p>{ERRORS[error] ?? ERRORS.network}</p>
      <div className="play-actions">
        <Link className="btn primary" href="/play">
          Создать свою партию
        </Link>
        <Link className="btn" href="/">
          На главную
        </Link>
      </div>
    </Card>
  );
}

function InviteCard() {
  const preview = useOnlineStore((s) => s.preview);
  const busy = useOnlineStore((s) => s.busy);
  if (!preview) return null;
  const mine: Color = preview.creatorColor === 'w' ? 'b' : 'w';
  return (
    <Card title="Вас вызывают на партию">
      <p className="play-opponent">
        <Avatar id={preview.creator.avatar} size={28} />
        <strong>{preview.creator.displayName || 'Соперник'}</strong> · {preview.creator.rating}
      </p>
      <p>Вы играете {colorName(mine, 'inst')} · без часов</p>
      <div className="play-actions">
        <button type="button" className="btn primary" disabled={busy} onClick={() => void useOnlineStore.getState().join()}>
          {busy ? 'Подключаемся…' : 'Принять вызов'}
        </button>
        <Link className="btn" href="/">
          Не сейчас
        </Link>
      </div>
    </Card>
  );
}

function WaitingCard() {
  const game = useOnlineStore((s) => s.game);
  const me = useOnlineStore((s) => s.me);
  const busy = useOnlineStore((s) => s.busy);
  const [copied, setCopied] = useState(false);
  const link = useMemo(
    () => (game?.inviteCode && typeof window !== 'undefined' ? window.location.origin + invitePath(game.id, game.inviteCode) : ''),
    [game],
  );
  if (!game) return null;
  const color = myColor(game, me);
  const copy = async () => {
    await navigator.clipboard?.writeText(link);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };
  const share = typeof navigator !== 'undefined' && 'share' in navigator;
  return (
    <Card title="Позовите друга">
      <div className="play-link">
        <input readOnly value={link} aria-label="Ссылка-приглашение" onFocus={(e) => e.currentTarget.select()} />
        <button type="button" className="btn primary" onClick={() => void copy()}>
          {copied ? 'Скопировано ✓' : 'Скопировать'}
        </button>
      </div>
      {share && (
        <button type="button" className="btn" onClick={() => void navigator.share({ title: 'Партия в шахматы', url: link })}>
          Поделиться
        </button>
      )}
      <p>
        Вы играете {color ? colorName(color, 'inst') : ''} · без часов
      </p>
      <p className="play-wait" aria-live="polite">
        Ждём соперника<span className="dots" />
      </p>
      <div className="play-actions">
        <button type="button" className="btn" disabled={busy} onClick={() => void useOnlineStore.getState().abort()}>
          Отменить
        </button>
      </div>
    </Card>
  );
}

function GameHud({ color }: { color: Color | null }) {
  const game = useOnlineStore((s) => s.game)!;
  const moves = useOnlineStore((s) => s.moves);
  const presence = useOnlineStore((s) => s.presence);
  const socket = useOnlineStore((s) => s.socket);
  const phase = useOnlineStore((s) => s.phase);
  const camera = useSceneStore((s) => s.camera);
  const orientation = useSceneStore((s) => s.orientation);
  const me = color ?? 'w';
  const opp: Color = me === 'w' ? 'b' : 'w';
  const player = (c: Color): PlayerInfo | null => (c === 'w' ? game.white : game.black);
  const turn: Color = moves.length % 2 === 0 ? 'w' : 'b';
  const store = useOnlineStore.getState();
  const offerByOpp = game.drawOfferBy === opp;
  const offerByMe = game.drawOfferBy === me;
  const over = phase === 'over';
  const result = over ? resultText(game, color) : null;

  return (
    <>
      {socket === 'reconnecting' && (
        <div className="play-banner warn" role="status">
          Связь потеряна. Переподключаемся…
        </div>
      )}
      <Plate info={player(opp)} color={opp} presence={presence[opp]} active={!over && turn === opp} pos="top" />
      <Plate info={player(me)} color={me} presence={presence[me]} active={!over && turn === me} pos="bottom" you />

      <aside className="play-panel" aria-label="Партия">
        <p className="play-status" aria-live="polite">
          {over ? `${result!.title}${result!.detail ? ` · ${result!.detail}` : ''}` : turn === me ? 'Ваш ход' : 'Ход соперника'}
        </p>
        <ol className="play-moves">
          {pairs(moves.map((m) => m.san)).map(([w, b], i) => (
            <li key={i}>
              <span>{w}</span>
              <span>{b ?? ''}</span>
            </li>
          ))}
        </ol>
        {offerByOpp && !over && (
          <DrawOfferNotice onAccept={() => void store.draw('accept')} onDecline={() => void store.draw('decline')} />
        )}
        <div className="play-buttons">
          {!over && color && (
            <>
              <OfferDrawButton
                offer={offerByMe ? 'mine' : offerByOpp ? 'theirs' : null}
                onOffer={() => void store.draw('offer')}
              />
              <ResignButton onResign={() => void store.resign()} />
            </>
          )}
          <button
            type="button"
            className="btn"
            onClick={() => useSceneStore.getState().setOrientation(orientation === 'w' ? 'b' : 'w')}
          >
            Перевернуть
          </button>
          <button
            type="button"
            className="btn"
            aria-pressed={camera === 'top'}
            onClick={() => useSceneStore.getState().setCamera(camera === 'top' ? 'player' : 'top')}
          >
            Сверху
          </button>
          <SettingsButton />
          {over && (
            <Link className="btn primary" href="/play">
              Новая партия
            </Link>
          )}
        </div>
      </aside>

    </>
  );
}

export function Plate({
  info,
  color,
  presence,
  active,
  pos,
  you = false,
}: {
  info: PlayerInfo | null;
  color: Color;
  presence: PresenceStatus;
  active: boolean;
  pos: 'top' | 'bottom';
  you?: boolean;
}) {
  // Свой ник и аватар — из localStorage (источник истины), соперника — из PlayerInfo сервера.
  const myName = useProfile((s) => s.displayName);
  const myAvatar = useProfile((s) => s.avatar);
  const name = you ? myName : info?.displayName || 'Соперник';
  return (
    <div className={`play-plate ${pos}${active ? ' active' : ''}`} data-testid={`plate-${pos}`}>
      <span className={`play-orb ${color}${presence === 'offline' ? '' : ` ${presence}`}`} aria-hidden />
      <Avatar id={you ? myAvatar : info?.avatar} size={30} />
      <span className="play-name">{name}</span>
      {you && <span className="play-you">вы</span>}
      {info && <span className="play-rating">{info.rating}</span>}
      {!you && <span className="play-presence">{PRESENCE_TEXT[presence]}</span>}
    </div>
  );
}

const PRESENCE_TEXT: Record<PresenceStatus, string> = {
  online: 'в сети',
  idle: 'отошёл',
  offline: 'не в сети',
};

export function pairs(sans: string[]): [string, string | undefined][] {
  const out: [string, string | undefined][] = [];
  for (let i = 0; i < sans.length; i += 2) out.push([sans[i]!, sans[i + 1]]);
  return out;
}
