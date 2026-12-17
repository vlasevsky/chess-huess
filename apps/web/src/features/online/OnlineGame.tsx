'use client';

import { invitePath, type Color, type PlayerInfo, type PresenceStatus } from '@chess/contract';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { GameBoard } from '@/components/board/GameBoard';
import { FlipButton } from '@/components/board/FlipButton';
import { useBoardStore } from '@/components/board/game/boardStore';
import { SettingsButton } from '@/components/profile/GuestBadge';
import { Avatar } from '@/components/profile/Avatar';
import { useProfile } from '@/features/profile/profileStore';
import { PlateMaterial, useMaterial } from '@/components/game/Material';
import type { Material } from '@chess/chess-core';
import { DrawOfferNotice, OfferDrawButton, ResignButton } from '@/components/game/GameActions';
import { choosePromotion } from '@/features/game/promotion';
import { clearPremove, premoveClick, premovesEnabled, takePremove } from '@/features/game/premoveBoard';
import { useSettings } from '@/features/settings/settingsStore';
import { formatClock, LOW_TIME_MS } from '@/features/local/clock';
import { onlineRemaining, serverNow, timeControlText } from './clock';
import { firstMoveBanner, firstMoveDeadline, type FirstMoveBanner } from './firstMove';
import { clickSquare, EMPTY_INPUT } from './moveInput';
import { myColor, rulesFor, useOnlineStore } from './onlineStore';
import { subscribeGame, trackActivity } from './socket';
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
    let activity: ReturnType<typeof trackActivity> | null = null;
    const socket = subscribeGame(gameId, {
      onEvent: s.handleEvent,
      onStatus: s.setSocket,
      onConnected: () => {
        // Новая подписка — уже активность; затем сверка позиции через GET.
        activity?.reset();
        void s.resync();
      },
    });
    activity = trackActivity(socket.activity);
    return () => {
      activity.stop();
      socket.close();
    };
  }, [gameId, participant]);

  useSceneSync();

  return (
    <section className="scene" aria-label="Доска">
      {/* Наблюдатель смотрит за белых; игрок — со своей стороны (за чёрных доска развёрнута). */}
      <GameBoard mode="play" orientation={color ?? 'w'} />
      <div className="play-overlay">
        {phase === 'loading' && <Card title="Расставляем фигуры…" />}
        {phase === 'error' && <ErrorCard />}
        {phase === 'invite' && <InviteCard />}
        {phase === 'waiting' && <WaitingCard />}
        {(phase === 'playing' || phase === 'over') && game && <GameHud color={color} />}
        {phase === 'over' && game && <ResultCard color={color} />}
      </div>
    </section>
  );
}

/** Позиция сцены следует за ходами партии; ввод хода — через onSquare. */
function useSceneSync() {
  const moves = useOnlineStore((s) => s.moves);
  const phase = useOnlineStore((s) => s.phase);
  const synced = useOnlineStore((s) => s.synced);
  const seenSync = useRef(synced);

  useEffect(() => {
    const scene = useBoardStore.getState();
    const target = moves.map((m) => [m.uci, m.san] as const);
    // После сверки с сервером (обновление вкладки, реконнект) — сразу актуальная позиция,
    // пропущенные ходы не проигрываются (3D* §4). Иначе — анимация одного нового хода.
    const resynced = seenSync.current !== synced;
    seenSync.current = synced;
    if (!resynced && target.length === scene.ply + 1) scene.playMove(target.at(-1)!);
    else if (target.length !== scene.ply) scene.loadMoves(target);
    // Пришёл ход соперника — предход уходит на сервер сразу, если ещё легален (CHE-62).
    // После сверки позиции (loadMoves) предхода уже нет.
    const s = useOnlineStore.getState();
    const color = myColor(s.game, s.me);
    if (s.game && color && s.phase === 'playing') {
      const rules = rulesFor(s.game, moves);
      if (rules.turn() === color) {
        const uci = takePremove(rules);
        if (uci) void s.move(uci);
      }
    }
  }, [moves, synced]);

  useEffect(() => {
    const scene = useBoardStore.getState();
    scene.loadMoves([]);
    return () => {
      scene.setOnSquare(null);
      scene.setInput(EMPTY_INPUT);
      scene.reset();
    };
  }, []);

  useEffect(() => {
    const scene = useBoardStore.getState();
    scene.setOnSquare(phase === 'playing' ? onSquare : null);
    // Партия закончилась (сдача, ничья) — открытое меню превращения закрываем.
    if (phase !== 'playing' && scene.promotion) scene.answerPromotion(null);
  }, [phase]);

  // Предход живёт только при включённой настройке, в идущей партии и при живом соединении:
  // при реконнекте локальный предход сбрасывается (CHE-62).
  const premoves = useSettings((s) => s.premoves);
  const socket = useOnlineStore((s) => s.socket);
  useEffect(() => {
    if (!premoves || phase !== 'playing' || socket === 'reconnecting') clearPremove();
  }, [premoves, phase, socket]);
}

function onSquare(square: string) {
  const { game, moves, me, move, sending, socket } = useOnlineStore.getState();
  if (!game) return;
  const color = myColor(game, me);
  const rules = rulesFor(game, moves);
  // Очередь соперника (в том числе пока свой ход ещё летит на сервер) — предход.
  if (color && rules.turn() !== color) {
    if (premovesEnabled() && socket !== 'reconnecting' && !rules.status().over) premoveClick(rules.fen(), color, square);
    return;
  }
  if (sending) return;
  const scene = useBoardStore.getState();
  const r = clickSquare(rules, color, scene.input, square);
  scene.setInput(r.input);
  if (r.kind === 'move') void move(r.uci);
  if (r.kind === 'promote' && color) void promote(r.from, r.to, color);
}

/** Превращение: меню над клеткой (или автоферзь). Отмена снимает выделение, ход не отправляется. */
async function promote(from: string, to: string, color: Color) {
  const piece = await choosePromotion({ from, to, color });
  useBoardStore.getState().setInput(EMPTY_INPUT);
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
      <p>
        Вы играете {colorName(mine, 'inst')} · {timeControlText(preview.timeControl)}
      </p>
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
        Вы играете {color ? colorName(color, 'inst') : ''} · {timeControlText(game.timeControl)}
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
  const me = color ?? 'w';
  const opp: Color = me === 'w' ? 'b' : 'w';
  const player = (c: Color): PlayerInfo | null => (c === 'w' ? game.white : game.black);
  const turn: Color = moves.length % 2 === 0 ? 'w' : 'b';
  const store = useOnlineStore.getState();
  const offerByOpp = game.drawOfferBy === opp;
  const offerByMe = game.drawOfferBy === me;
  const over = phase === 'over';
  // Срок первого хода (полуходы 0 и 1); дальше — обычные часы.
  const deadline = over ? null : firstMoveDeadline(game, moves);
  const now = useServerTicker(!over && (game.clockRunningSince !== null || deadline !== null));
  const clockOf = (c: Color) => onlineRemaining(game, c, now);
  const flagged = !over && game.clockRunningSince !== null && clockOf(turn) === 0;
  // По нашим часам срок первого хода вышел, а `game_over` нет — та же сверка, что и при флаге.
  const firstMoveExpired = deadline !== null && now >= deadline;
  useFlagResync(flagged || firstMoveExpired);
  const oppOffline = !over && color !== null && socket === 'online' && presence?.[opp] === 'offline';
  const material = useMaterial(game.currentFen, game.initialFen);
  const connection = socket === 'reconnecting' ? 'Соединение потеряно, переподключаемся…' : oppOffline ? 'Соперник переподключается…' : null;
  // Слот баннера один: баннер связи важнее подсказки о первом ходе.
  const firstMove = !connection && deadline !== null ? firstMoveBanner(turn, color, deadline, now) : null;
  const aborted = over && game.status === 'aborted';

  return (
    <>
      <BannerSlot>
        {connection ? (
          <ReconnectBanner key={connection} text={connection} />
        ) : (
          firstMove && <FirstMoveNotice key={deadline} banner={firstMove} />
        )}
      </BannerSlot>
      <Plate info={player(opp)} color={opp} presence={presence?.[opp] ?? 'offline'} active={!over && turn === opp} pos="top" ms={clockOf(opp)} material={material} />
      <Plate info={player(me)} color={me} presence={presence?.[me] ?? 'offline'} active={!over && turn === me} pos="bottom" you ms={clockOf(me)} material={material} />

      <aside className="play-panel" aria-label="Партия">
        <p className="play-status" aria-live="polite">
          {aborted ? (
            <>
              Партия отменена<small>{resultText(game, color).detail}</small>
            </>
          ) : over ? (
            'Партия окончена'
          ) : turn === me ? (
            'Ваш ход'
          ) : (
            'Ход соперника'
          )}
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
              {/* До первых ходов обеих сторон ничья не нужна, а её предложение сдвинуло бы `updatedAt` — срок белых. */}
              {moves.length >= 2 && (
                <OfferDrawButton
                  offer={offerByMe ? 'mine' : offerByOpp ? 'theirs' : null}
                  onOffer={() => void store.draw('offer')}
                />
              )}
              <ResignButton onResign={() => void store.resign()} />
            </>
          )}
          <FlipButton />
          <SettingsButton />
        </div>
      </aside>

    </>
  );
}

/** Карточка итога поверх доски, как в «Против ИИ» и «Вдвоём»: заголовок, причина, что дальше. */
function ResultCard({ color }: { color: Color | null }) {
  const game = useOnlineStore((s) => s.game)!;
  const { title, detail } = resultText(game, color);
  return (
    <div className="play-card local-result" role="dialog" aria-label="Итог партии">
      <h2>{title}</h2>
      {detail && <p>{detail}</p>}
      <div className="play-actions">
        <Link className="btn primary" href="/play">
          Новая партия
        </Link>
        <Link className="btn" href="/">
          На главную
        </Link>
      </div>
    </div>
  );
}

export function Plate({
  info,
  color,
  presence,
  active,
  pos,
  you = false,
  ms = null,
  material,
}: {
  info: PlayerInfo | null;
  color: Color;
  presence: PresenceStatus;
  active: boolean;
  pos: 'top' | 'bottom';
  you?: boolean;
  /** Остаток часов, мс; `null` — без лимита, часы скрыты. */
  ms?: number | null;
  /** Взятые фигуры и перевес; нет — не показываются. */
  material?: Material;
}) {
  // Свой ник и аватар — из localStorage (источник истины), соперника — из PlayerInfo сервера.
  const myName = useProfile((s) => s.displayName);
  const myAvatar = useProfile((s) => s.avatar);
  const name = you ? myName : info?.displayName || 'Соперник';
  const low = ms !== null && ms < LOW_TIME_MS;
  return (
    <div className={`play-plate ${pos}${active ? ' active' : ''}`} data-testid={`plate-${pos}`}>
      <span className={`play-orb ${color}${presence === 'offline' ? '' : ` ${presence}`}`} aria-hidden />
      <Avatar id={you ? myAvatar : info?.avatar} size={30} />
      <span className="play-name">{name}</span>
      {you && <span className="play-you">вы</span>}
      {info && <span className="play-rating">{info.rating}</span>}
      {!you && <span className="play-presence">{PRESENCE_TEXT[presence]}</span>}
      {material && <PlateMaterial color={color} material={material} />}
      {ms !== null && (
        <span
          className={`play-clock${low ? ' low' : ''}${low && active ? ' pulse' : ''}`}
          role="timer"
          aria-label={you ? 'Ваши часы' : 'Часы соперника'}
        >
          {formatClock(ms)}
        </span>
      )}
    </div>
  );
}

/** Серверное время, пока идут часы: перерисовка 10 раз в секунду. */
const TICK_MS = 100;
function useServerTicker(running: boolean): number {
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(serverNow()), TICK_MS);
    return () => window.clearInterval(id);
  }, [running]);
  return now;
}

/**
 * Флаг фиксирует сервер и присылает `game_over`. Если по нашим часам время вышло,
 * а события нет (оборвалась связь), через 2 с сверяемся через GET.
 */
const FLAG_RESYNC_MS = 2000;
function useFlagResync(flagged: boolean) {
  useEffect(() => {
    if (!flagged) return;
    const id = window.setTimeout(() => void useOnlineStore.getState().resync(), FLAG_RESYNC_MS);
    return () => window.clearTimeout(id);
  }, [flagged]);
}

/** Слот баннера поверх верхней границы сцены: не блокирует доску и не уводит из партии. */
function BannerSlot({ children }: { children: React.ReactNode }) {
  return (
    <div className="play-banner-slot" aria-live="polite">
      {children}
    </div>
  );
}

/** Баннер связи: «Соединение потеряно…», «Соперник переподключается…». */
function ReconnectBanner({ text }: { text: string }) {
  return (
    <div className="play-banner warn" role="status">
      <span className="play-banner-spinner" aria-hidden />
      {text}
    </div>
  );
}

/**
 * «30 секунд на первый ход» (docs/design/first-move.md): живой отсчёт, `urgent` при ≤ 10 с и моём ходе.
 * Число тикает только визуально; скринридеру — статичная фраза и одно «Осталось 10 секунд».
 */
function FirstMoveNotice({ banner }: { banner: FirstMoveBanner }) {
  return (
    <div className={`play-banner ${banner.kind}`} role="status" data-testid="first-move-banner">
      <span className="play-hourglass" aria-hidden />
      <span aria-hidden>
        {banner.mine ? <b>{banner.lead}</b> : banner.lead} Партия отменится через <span className="play-banner-num">{banner.sec}</span>
        {'\u00a0'}с
      </span>
      <span className="visually-hidden">{banner.sr}</span>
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
