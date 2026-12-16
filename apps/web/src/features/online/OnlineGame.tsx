'use client';

import { invitePath, type Color, type PlayerInfo } from '@chess/contract';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { SceneLoader } from '@/components/scene/SceneLoader';
import { useSceneStore } from '@/components/scene/game/sceneStore';
import { clickSquare, EMPTY_INPUT, PROMOTIONS } from './moveInput';
import { myColor, rulesFor, useOnlineStore } from './onlineStore';
import { subscribeGame } from './socket';
import { colorName, ERRORS, resultText } from './texts';

const PIECE_NAMES = { q: 'Ферзь', r: 'Ладья', b: 'Слон', n: 'Конь' } as const;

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

  useSceneSync(color);

  return (
    <section className="scene" aria-label="3D-сцена">
      <SceneLoader mode="play" />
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
function useSceneSync(color: Color | null) {
  const moves = useOnlineStore((s) => s.moves);
  const phase = useOnlineStore((s) => s.phase);

  useEffect(() => {
    const scene = useSceneStore.getState();
    const target = moves.map((m) => [m.uci, m.san] as const);
    if (target.length === scene.ply + 1) scene.playMove(target.at(-1)!);
    else if (target.length !== scene.ply) scene.loadMoves(target);
  }, [moves]);

  useEffect(() => {
    useSceneStore.getState().setOrientation(color ?? 'w');
  }, [color]);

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
    useSceneStore.getState().setOnSquare(phase === 'playing' ? onSquare : null);
  }, [phase]);
}

/** Промоушен ждёт выбора фигуры: от этого состояния зависит карточка выбора. */
let promotionListener: ((p: { from: string; to: string } | null) => void) | null = null;

function onSquare(square: string) {
  const { game, moves, me, move, sending } = useOnlineStore.getState();
  if (!game || sending) return;
  const scene = useSceneStore.getState();
  const r = clickSquare(rulesFor(game, moves), myColor(game, me), scene.input, square);
  scene.setInput(r.input);
  if (r.kind === 'move') void move(r.uci);
  if (r.kind === 'promote') promotionListener?.({ from: r.from, to: r.to });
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
        <strong>{preview.creator.username}</strong> · {preview.creator.rating}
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
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);

  useEffect(() => {
    promotionListener = setPromotion;
    return () => {
      promotionListener = null;
    };
  }, []);

  const me = color ?? 'w';
  const opp: Color = me === 'w' ? 'b' : 'w';
  const player = (c: Color): PlayerInfo | null => (c === 'w' ? game.white : game.black);
  const turn: Color = moves.length % 2 === 0 ? 'w' : 'b';
  const store = useOnlineStore.getState();
  const offerByOpp = game.drawOfferBy === opp;
  const offerByMe = game.drawOfferBy === me;
  const over = phase === 'over';
  const result = over ? resultText(game, color) : null;

  const pick = (p: (typeof PROMOTIONS)[number]) => {
    if (!promotion) return;
    setPromotion(null);
    useSceneStore.getState().setInput(EMPTY_INPUT);
    void store.move(promotion.from + promotion.to + p);
  };

  return (
    <>
      {socket === 'reconnecting' && (
        <div className="play-banner warn" role="status">
          Связь потеряна. Переподключаемся…
        </div>
      )}
      <Plate info={player(opp)} color={opp} online={presence[opp]} active={!over && turn === opp} pos="top" />
      <Plate info={player(me)} color={me} online={presence[me]} active={!over && turn === me} pos="bottom" you />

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
          <div className="play-offer" role="status">
            Соперник предлагает ничью
            <div className="play-actions">
              <button type="button" className="btn primary" onClick={() => void store.draw('accept')}>
                Принять
              </button>
              <button type="button" className="btn" onClick={() => void store.draw('decline')}>
                Отклонить
              </button>
            </div>
          </div>
        )}
        <div className="play-buttons">
          {!over && color && (
            <>
              <button type="button" className="btn" disabled={offerByMe} onClick={() => void store.draw('offer')}>
                {offerByMe ? 'Ничья предложена' : 'Предложить ничью'}
              </button>
              {confirmResign ? (
                <>
                  <button type="button" className="btn danger" onClick={() => void store.resign()}>
                    Да, сдаться
                  </button>
                  <button type="button" className="btn" onClick={() => setConfirmResign(false)}>
                    Нет
                  </button>
                </>
              ) : (
                <button type="button" className="btn" onClick={() => setConfirmResign(true)}>
                  Сдаться
                </button>
              )}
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
          {over && (
            <Link className="btn primary" href="/play">
              Новая партия
            </Link>
          )}
        </div>
      </aside>

      {promotion && (
        <div className="play-promotion" role="dialog" aria-label="Превращение пешки">
          {PROMOTIONS.map((p) => (
            <button key={p} type="button" className="btn" onClick={() => pick(p)}>
              {PIECE_NAMES[p]}
            </button>
          ))}
          <button type="button" className="btn" onClick={() => setPromotion(null)}>
            Отмена
          </button>
        </div>
      )}
    </>
  );
}

function Plate({
  info,
  color,
  online,
  active,
  pos,
  you = false,
}: {
  info: PlayerInfo | null;
  color: Color;
  online: boolean;
  active: boolean;
  pos: 'top' | 'bottom';
  you?: boolean;
}) {
  return (
    <div className={`play-plate ${pos}${active ? ' active' : ''}`}>
      <span className={`play-orb ${color}${online ? ' online' : ''}`} aria-hidden />
      <span className="play-name">{you ? 'Вы' : (info?.username ?? 'Соперник')}</span>
      {info && <span className="play-rating">{info.rating}</span>}
      {!you && <span className="play-presence">{online ? 'в сети' : 'не в сети'}</span>}
    </div>
  );
}

export function pairs(sans: string[]): [string, string | undefined][] {
  const out: [string, string | undefined][] = [];
  for (let i = 0; i < sans.length; i += 2) out.push([sans[i]!, sans[i + 1]]);
  return out;
}
