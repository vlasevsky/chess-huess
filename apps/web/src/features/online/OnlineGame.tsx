'use client';

import {
  invitePath,
  REACTION_IDS,
  REACTION_LABELS,
  TAKEBACK_TIMEOUT_MS,
  type Color,
  type PlayerInfo,
  type PresenceStatus,
  type ReactionId,
} from '@chess/contract';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { GameBoard } from '@/components/board/GameBoard';
import { useSkinnedTheme } from '@/components/board/theme';
import { useReviewFen, useReviewGame, useReviewOpen, useReviewScene, useReviewScreen } from '@/features/review/hooks';
import { ReviewBoardLayer, ReviewButton, ReviewNote, ReviewPanel, useCanReview } from '@/features/review/Review';
import type { ReviewPlayer } from '@/features/review/parts';
import { useBoardStore } from '@/components/board/game/boardStore';
import { AppShell, PanelBody, PanelFoot } from '@/components/layout/AppShell';
import { usePhone } from '@/components/layout/usePhone';
import { BRAND_LOGO } from '@/features/about/brand';
import { useTabTitle } from '@/features/about/useTabTitle';
import { NewMonsterNote } from '@/features/album/NewMonsterNote';
import { AddOpponent } from '@/components/friends/AddOpponent';
import { Avatar } from '@/components/profile/Avatar';
import { useProfile } from '@/features/profile/profileStore';
import { useMaterial } from '@/components/game/Material';
import type { Material } from '@chess/chess-core';
import { DrawOfferNotice, OfferDrawButton, ResignButton } from '@/components/game/GameActions';
import { flipBoard, PhoneBarButton, PhoneCheckButton, PhoneMatch, PhoneMore, PhoneReaction, SheetClocks, SheetItem } from '@/components/game/PhoneMatch';
import { Clock, FlipBoardButton, MatchStatus, MoveList, movesMeta, PlayerPlate, ResultCard, ShowResultButton, useCheckedSide } from '@/components/game/Match';
import { useResultShown, useResultView } from '@/components/game/resultView';
import { StateArt, useOfflineArt } from '@/components/ui/StateArt';
import { AlertIcon, BackIcon, CheckIcon, CopyIcon, DrawIcon, FlipIcon, HomeIcon, HourglassIcon, ShareIcon, UndoIcon } from '@/components/ui/icons';
import { useWaitStage, WaitNote } from '@/components/ui/WaitNote';
import { choosePromotion } from '@/features/game/promotion';
import { applyClick } from '@/features/game/moveHint';
import { clearPremove, premoveClick, premovesEnabled, takePremove } from '@/features/game/premoveBoard';
import { NewRatedGame } from '@/features/rated/NewRatedGame';
import { RatingResult } from '@/features/rated/RatingChange';
import { useSettings } from '@/features/settings/settingsStore';
import { LOW_TIME_MS, timeControlNote } from '@/features/game/clock';
import { EmoteBubble } from './Emote';
import { onlineRemaining, serverNow, timeControlText } from './clock';
import { firstMoveBanner, firstMoveDeadline, type FirstMoveBanner } from './firstMove';
import { clickSquare, EMPTY_INPUT } from './moveInput';
import { useAccountDialog } from '@/features/account/accountDialog';
import { useSession } from '@/features/account/useSession';
import { myColor, rulesFor, useOnlineStore } from './onlineStore';
import { PhoneRematch } from './PhoneRematch';
import { OnlineRematchRow, useRematchBanner, useRematchRedirect } from './Rematch';
import { subscribeGame, trackActivity } from './socket';
import { colorName, linkError, resultText, START_NOTE } from './texts';
import { INVITE_SHARE_TEXT, telegramShareUrl, whatsappShareUrl } from './inviteShare';
import { MoveCheckSlot, useMoveCheckAction, useMoveCheckGame } from '@/features/moveCheck/MoveCheck';
import { HistoryBanner, useHistoryControls, useHistoryView } from '@/features/game/historyView';
import { recordHistoryGame } from '@/features/history/historyStore';
import { formatSeriesScore, getSeriesScore, recordSeriesResult } from './seriesStore';

/** Экран онлайн-партии: лобби (приглашение, ожидание), игра, итог. Маршрут /play/{id}?code=… */
export function OnlineGame({ gameId, code }: { gameId: string; code: string | null }) {
  const phase = useOnlineStore((s) => s.phase);
  const game = useOnlineStore((s) => s.game);
  const preview = useOnlineStore((s) => s.preview);
  const error = useOnlineStore((s) => s.error);
  const me = useOnlineStore((s) => s.me);
  const color = myColor(game, me);
  const participant = color !== null;

  useEffect(() => {
    void useOnlineStore.getState().open(gameId, code);
    return () => useOnlineStore.getState().reset();
  }, [gameId, code]);

  // Сокет — только участнику.
  const reactRef = useRef<((code: ReactionId) => void) | null>(null);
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
    reactRef.current = (code) => socket.react?.(code);
    activity = trackActivity(socket.activity);
    return () => {
      reactRef.current = null;
      activity.stop();
      socket.close();
    };
  }, [gameId, participant]);

  useSceneSync();
  // Подписка на топик живёт, пока игрок на итоге или в разборе: события реванша и `presence`.
  useRematchRedirect(gameId);

  // Друг, открывший ссылку, видит доску со своей стороны ещё до принятия вызова.
  const inviteColor: Color | null = phase === 'invite' && preview ? (preview.creatorColor === 'w' ? 'b' : 'w') : null;
  // Наблюдатель смотрит за белых; игрок — со своей стороны (за чёрных доска развёрнута).
  const orientation: Color = color ?? inviteColor ?? 'w';
  const inGame = (phase === 'playing' || phase === 'over') && game;

  if (inGame) return <GameScreen color={color} orientation={orientation} onReact={(c) => reactRef.current?.(c)} />;
  if (phase === 'waiting') return <WaitingScreen orientation={orientation} />;

  let view: { top?: ReactNode; bottom?: ReactNode; panel: ReactNode; label: string };
  if (phase === 'invite') view = { ...invitePlates(), panel: <InvitePanel />, label: 'Вас вызывают на партию' };
  else if (phase === 'error') view = { panel: <ErrorPanel />, label: linkError(error).title };
  else view = { panel: <LoadingPanel />, label: 'Загрузка' };

  return (
    <AppShell
      // На телефоне причина ошибки важнее пустой доски: иначе она под нижним краем экрана (CHE-260).
      boardRole={phase === 'error' ? 'decor' : view.top ? 'preview' : 'play'}
      // Доска на телефоне сразу стоит там же, где в партии: после загрузки она не прыгает.
      phone={phase === 'error' || view.top ? undefined : { view: 'match', title: 'Загрузка' }}
      board={<GameBoard orientation={orientation} />}
      top={view.top}
      bottom={view.bottom}
      panel={view.panel}
      panelLabel={view.label}
    />
  );
}

/** Позиция сцены следует за ходами партии; ввод хода — через onSquare. */
function useSceneSync() {
  const moves = useOnlineStore((s) => s.moves);
  const phase = useOnlineStore((s) => s.phase);
  const synced = useOnlineStore((s) => s.synced);
  const viewPly = useHistoryView((s) => s.viewPly);
  const seenSync = useRef(synced);

  useEffect(() => {
    const scene = useBoardStore.getState();
    const target = moves.map((m) => [m.uci, m.san] as const);
    if (viewPly !== null) {
      scene.loadMoves(target.slice(0, viewPly), { keepPremove: true });
      return;
    }
    // После сверки с сервером (обновление вкладки, реконнект) — сразу актуальная позиция,
    // пропущенные ходы не проигрываются (3D* §4). Иначе — анимация одного нового хода.
    const resynced = seenSync.current !== synced;
    seenSync.current = synced;
    if (!resynced && target.length === scene.ply + 1) scene.playMove(target.at(-1)!);
    else if (target.length !== scene.ply) scene.loadMoves(target, { keepPremove: !resynced });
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
  }, [moves, synced, viewPly]);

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
    scene.setOnSquare(phase === 'playing' && viewPly === null ? onSquare : null);
    // Партия закончилась (сдача, ничья) — открытое меню превращения закрываем.
    if (phase !== 'playing' && scene.promotion) scene.answerPromotion(null);
  }, [phase, viewPly]);

  // Предход живёт только при включённой настройке, в идущей партии и при живом соединении:
  // при реконнекте локальный предход сбрасывается (CHE-62).
  const premoves = useSettings((s) => s.premoves);
  const socket = useOnlineStore((s) => s.socket);
  useEffect(() => {
    if (!premoves || phase !== 'playing' || socket === 'reconnecting') clearPremove();
  }, [premoves, phase, socket]);
}

function onSquare(square: string, drop?: boolean) {
  const { game, moves, me, move, sending, socket } = useOnlineStore.getState();
  if (!game) return;
  const color = myColor(game, me);
  const rules = rulesFor(game, moves);
  // Очередь соперника (в том числе пока свой ход ещё летит на сервер) — предход.
  const waiting = color !== null && rules.turn() !== color;
  if (waiting && premovesEnabled() && socket !== 'reconnecting' && !rules.status().over) {
    premoveClick(rules.fen(), color, square, drop);
    return;
  }
  if (sending && !waiting) return;
  const r = clickSquare(rules, color, useBoardStore.getState().input, square, drop);
  applyClick(r);
  if (r.kind === 'move') void move(r.uci);
  if (r.kind === 'promote' && color) void promote(r.from, r.to, color);
}

/** Превращение: меню над клеткой (или автоферзь). Отмена снимает выделение, ход не отправляется. */
async function promote(from: string, to: string, color: Color) {
  const piece = await choosePromotion({ from, to, color });
  useBoardStore.getState().setInput(EMPTY_INPUT);
  if (piece && useOnlineStore.getState().phase === 'playing') void useOnlineStore.getState().move(from + to + piece);
}

function LoadingPanel() {
  const slow = useWaitStage(true) === 'slow';
  return (
    <PanelBody>
      <div className="loading brand-loading" role="status">
        <img src={BRAND_LOGO} alt="" width={200} height={200} />
        <span>
          <span className="spin" aria-hidden />
          Расставляем фигуры…
        </span>
        {slow && <p className="hint-text">Связь медленная, ждём ответа сервера.</p>}
      </div>
    </PanelBody>
  );
}

/** Ссылка не открылась: почему и что делать дальше (docs/design/lobby.md, «Ссылка не сработала»). */
function ErrorPanel() {
  const error = useOnlineStore((s) => s.error);
  const busy = useOnlineStore((s) => s.busy);
  const session = useSession();
  const { title, text, retry } = linkError(error);
  const again = () => void useOnlineStore.getState().retry();
  const login = () => useAccountDialog.getState().openAuth('login');

  // Вошли в аккаунт на этом экране или в соседней вкладке — партия могла оказаться своей.
  const player = session.profile?.id;
  const seen = useRef(player);
  useEffect(() => {
    if (!player || player === seen.current) return;
    seen.current = player;
    void useOnlineStore.getState().retry();
  }, [player]);

  // Связь вернулась — пробуем сами.
  useEffect(() => {
    if (error !== 'network') return;
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, [error]);

  const maybeMine = (error === 'already_full' || error === 'foreign_game') && session.status !== 'expired';
  return (
    <>
      <PanelBody>
        {error === 'network' ? (
          <div className="empty-card with-art link-error" role="alert">
            <StateArt name="offline" />
            <h1 className="h2">{title}</h1>
            <p>{text}</p>
          </div>
        ) : (
          <div className="link-error" role="alert">
            <h1 className="h2">{title}</h1>
            <p>{text}</p>
          </div>
        )}
        {maybeMine && (
          <div className="link-error-mine">
            <p className="hint-text">Это ваша партия? Откройте ссылку в том же браузере, где начали играть, или войдите в свой аккаунт.</p>
            {session.status !== 'account' && (
              <button type="button" className="link-btn" onClick={login}>
                Войти в аккаунт
              </button>
            )}
          </div>
        )}
      </PanelBody>
      <PanelFoot>
        {error === 'session_expired' ? (
          <button type="button" className="btn primary block" onClick={login}>
            Войти снова
          </button>
        ) : retry ? (
          <button type="button" className="btn primary block" disabled={busy} aria-busy={busy} onClick={again}>
            {busy ? 'Пробуем…' : 'Повторить'}
          </button>
        ) : (
          <Link className="btn primary block" href="/play">
            Создать приглашение
          </Link>
        )}
        <Link className="btn ghost block" href="/">
          На главную
        </Link>
      </PanelFoot>
    </>
  );
}

/** Плашки до принятия вызова: сверху вызывающий, снизу я. В сети ли он, превью не говорит (контракт, `InvitePreview`). */
function invitePlates() {
  return { top: <InviteCreatorPlate />, bottom: <MyLobbyPlate pos="bottom" /> };
}

function InviteCreatorPlate() {
  const preview = useOnlineStore((s) => s.preview);
  if (!preview) return null;
  return (
    <PlayerPlate
      avatar={preview.creator.avatar}
      name={preview.creator.displayName || 'Соперник'}
      active={false}
      color={preview.creatorColor}
      pos="top"
    >
      <span className="muted">Приглашает вас</span>
    </PlayerPlate>
  );
}

/** Моя плашка в лобби: ник, «Вы» (CHE-123: без рейтинга). */
function MyLobbyPlate({ pos, color = 'w' }: { pos: 'top' | 'bottom'; color?: Color }) {
  const name = useProfile((s) => s.displayName);
  const avatar = useProfile((s) => s.avatar);
  return <PlayerPlate avatar={avatar} name={name} tag="Вы" active={false} color={color} pos={pos} />;
}

function Facts({ color, control }: { color: Color; control: string }) {
  const pieces = useSkinnedTheme().pieces;
  return (
    <div className="facts">
      <span className="fact">
        <img src={pieces.src(color, 'k')} alt="" />
        <span>
          Вы играете <b>{colorName(color, 'inst')}</b>
        </span>
      </span>
      <span className="fact">
        <HourglassIcon />
        <b>{control}</b>
      </span>
    </div>
  );
}

function InvitePanel() {
  const preview = useOnlineStore((s) => s.preview);
  const busy = useOnlineStore((s) => s.busy);
  const failed = useOnlineStore((s) => s.error !== null);
  if (!preview) return null;
  const mine: Color = preview.creatorColor === 'w' ? 'b' : 'w';
  return (
    <>
      <PanelBody>
        <h1 className="h2">Вас вызывают на партию</h1>
        <div className="challenger">
          <Avatar id={preview.creator.avatar} size={96} />
          <b>{preview.creator.displayName || 'Соперник'}</b>
        </div>
        <Facts color={mine} control={timeControlText(preview.timeControl)} />
        <p className="hint-text time-note">{timeControlNote(preview.timeControl)}</p>
        <p className="start-note">{START_NOTE}</p>
      </PanelBody>
      <PanelFoot>
        {/* У кнопки, а не в тексте: на телефоне текст уходит под неё (CHE-265). */}
        {failed && (
          <div className="notice" role="alert">
            <AlertIcon />
            <div>
              <b>Не удалось принять вызов</b>
              <p>Сервер не ответил. Приглашение в силе, проверьте интернет и повторите.</p>
            </div>
          </div>
        )}
        <WaitNote text={busy ? 'Принимаем вызов…' : null} />
        <button
          type="button"
          className="btn primary block"
          disabled={busy}
          aria-busy={busy}
          onClick={() => void useOnlineStore.getState().join()}
        >
          {failed ? 'Повторить' : 'Принять вызов'}
        </button>
        <Link className="btn ghost block" href="/">
          Не сейчас
        </Link>
      </PanelFoot>
    </>
  );
}

/** Лобби создателя (docs/design/lobby.md): пустая плашка соперника, ссылка, ожидание. */
function WaitingScreen({ orientation }: { orientation: Color }) {
  const game = useOnlineStore((s) => s.game);
  const me = useOnlineStore((s) => s.me);
  const color = myColor(game, me) ?? 'w';
  const opp: Color = color === 'w' ? 'b' : 'w';
  const initial = game?.timeControl ? game.timeControl.initialSec * 1000 : null;
  return (
    <AppShell
      boardRole="preview"
      board={<GameBoard orientation={orientation} />}
      top={
        <>
          <div className="plate ghost top" data-testid="plate-ghost">
            <span className="socket" aria-hidden>
              ?
            </span>
            <div className="info">
              <div className="name">
                <span className="nm">Ждём соперника</span>
              </div>
              <div className="meta">
                <span className="muted">Место свободно</span>
              </div>
            </div>
          </div>
          {initial !== null && <Clock ms={initial} running={false} label={`Часы: ${colorName(opp)}`} />}
        </>
      }
      bottom={
        <>
          <MyLobbyPlate pos="bottom" color={color} />
          {initial !== null && <Clock ms={initial} running={false} label="Ваши часы" />}
        </>
      }
      panel={<WaitingPanel />}
      panelLabel="Позовите друга"
    />
  );
}

/** Сколько держим «✓ Скопировано». */
const COPIED_MS = 2000;

function WaitingPanel() {
  const game = useOnlineStore((s) => s.game);
  const me = useOnlineStore((s) => s.me);
  const busy = useOnlineStore((s) => s.busy);
  const abortFailed = useOnlineStore((s) => s.abortFailed);
  const [copied, setCopied] = useState(false);
  const link = useMemo(
    () => (game?.inviteCode && typeof window !== 'undefined' ? window.location.origin + invitePath(game.id, game.inviteCode) : ''),
    [game],
  );
  if (!game) return null;
  const color = myColor(game, me) ?? 'w';
  const copy = async () => {
    try {
      await navigator.clipboard?.writeText(link);
    } catch {
      // Нет доступа к буферу — ссылку можно скопировать из поля вручную.
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), COPIED_MS);
  };
  const share = typeof navigator !== 'undefined' && 'share' in navigator;
  const cancel = () => void useOnlineStore.getState().abort();
  return (
    <>
      <PanelBody>
        <Link className="back" href="/" onClick={cancel}>
          <BackIcon />
          Новая партия
        </Link>
        <div>
          <h1 className="h2">Позовите друга</h1>
          <p className="lede">Отправьте ссылку любым способом.</p>
        </div>
        <div className="wait" role="status" aria-live="polite">
          <StateArt name="waiting" />
          <div>
            <b>Ждём, пока друг примет вызов</b>
            <p>{START_NOTE}</p>
          </div>
        </div>
        <Facts color={color} control={timeControlText(game.timeControl)} />
        <div className="group">
          <label className="label" htmlFor="invite-link">
            Ссылка-приглашение
          </label>
          <div className="field link">
            <input id="invite-link" readOnly value={link} title={link} onFocus={(e) => e.currentTarget.select()} />
            <button type="button" className={`btn gold${copied ? ' done' : ''}`} onClick={() => void copy()}>
              {copied ? <CheckIcon /> : <CopyIcon />}
              {copied ? 'Скопировано' : 'Скопировать'}
            </button>
          </div>
          <span className="visually-hidden" aria-live="polite">
            {copied ? 'Ссылка скопирована' : ''}
          </span>
          {link && (
            <div className="row">
              <a
                className="btn"
                href={telegramShareUrl(link, INVITE_SHARE_TEXT)}
                target="_blank"
                rel="noopener noreferrer"
              >
                Telegram
              </a>
              <a
                className="btn"
                href={whatsappShareUrl(link, INVITE_SHARE_TEXT)}
                target="_blank"
                rel="noopener noreferrer"
              >
                WhatsApp
              </a>
            </div>
          )}
          {share && (
            <button
              type="button"
              className="btn"
              onClick={() => void navigator.share({ title: 'Партия в шахматы', text: INVITE_SHARE_TEXT, url: link }).catch(() => {})}
            >
              <ShareIcon />
              Поделиться
            </button>
          )}
          {abortFailed && (
            <div className="notice" role="alert">
              <AlertIcon />
              <div>
                <b>Не удалось отменить приглашение</b>
                <p>Оно ещё действует. Проверьте интернет и попробуйте ещё раз.</p>
              </div>
            </div>
          )}
          <div className="invite-terms">
            <p className="hint-text">Приглашение действует 24 часа.</p>
            <button type="button" className="btn ghost" disabled={busy} onClick={cancel}>
              Отменить приглашение
            </button>
          </div>
        </div>
      </PanelBody>
    </>
  );
}

/** Match онлайн: плашки с часами, баннер связи / первого хода, панель партии, итог поверх доски. */
function GameScreen({ color, orientation, onReact }: { color: Color | null; orientation: Color; onReact: (code: ReactionId) => void }) {
  const game = useOnlineStore((s) => s.game)!;
  const moves = useOnlineStore((s) => s.moves);
  const presence = useOnlineStore((s) => s.presence);
  const socket = useOnlineStore((s) => s.socket);
  const phase = useOnlineStore((s) => s.phase);
  const me = color ?? 'w';
  const opp: Color = me === 'w' ? 'b' : 'w';
  const player = (c: Color): PlayerInfo | null => (c === 'w' ? game.white : game.black);
  const turn: Color = moves.length % 2 === 0 ? 'w' : 'b';
  const over = phase === 'over';
  // Партия сыграна до конца, оба сделали хотя бы ход.
  const played = over && color !== null && game.status === 'finished' && moves.length >= 2;
  // Ушастик (CHE-204): партия с другом по ссылке.
  const playedWithFriend = played && !game.rated;
  useEffect(() => {
    if (playedWithFriend) useOnlineStore.getState().playedWithFriend();
  }, [playedWithFriend]);
  // Ход, закончивший партию, приходит без `finishedAt`: ждём полную партию.
  const finishedAt = played ? game.finishedAt : null;
  useEffect(() => {
    if (finishedAt) useOnlineStore.getState().countForQuests();
  }, [finishedAt]);
  // Game Review (CHE-45): каждый игрок считает разбор у себя (контракт §5, «Детерминизм разбора»).
  useReviewGame(over && game.status === 'finished', moves.map((m) => m.uci), game.result, game.endReason, game.initialFen);
  useReviewScene();
  const reviewOpen = useReviewOpen();
  const viewPly = useHistoryView((s) => s.viewPly);
  useHistoryControls(moves.length, !over && !reviewOpen);
  const resultShown = useResultShown(over) && !reviewOpen;
  useTabTitle(reviewOpen ? 'Разбор партии' : `Против ${player(opp)?.displayName || 'соперника'}`, !over && turn === color);
  // Срок первого хода (полуходы 0 и 1) в партии с часами; дальше — обычные часы. Без лимита срока нет.
  const deadline = over ? null : firstMoveDeadline(game, moves);
  const now = useServerTicker(!over && (game.clockRunningSince !== null || deadline !== null));
  const clockOf = (c: Color) => onlineRemaining(game, c, now);
  const flagged = !over && game.clockRunningSince !== null && clockOf(turn) === 0;
  // По нашим часам срок первого хода вышел, а `game_over` нет — та же сверка, что и при флаге.
  const firstMoveExpired = deadline !== null && now >= deadline;
  useFlagResync(flagged || firstMoveExpired);
  const opponentSeenOnline = useOnlineStore((s) => s.opponentSeenOnline);
  const oppOffline = !over && color !== null && socket === 'online' && opponentSeenOnline && presence?.[opp] === 'offline';
  const material = useMaterial(useReviewFen(game.currentFen), game.initialFen);
  const connection = socket === 'reconnecting' ? 'Соединение потеряно, переподключаемся…' : oppOffline ? 'Соперник переподключается…' : null;
  const rematchBanner = useRematchBanner();
  // Слот баннера один: баннер связи важнее подсказки о первом ходе.
  const firstMove = !connection && deadline !== null ? firstMoveBanner(turn, color, deadline, now) : null;
  const running = !over && game.clockRunningSince !== null;
  const myMs = clockOf(me);
  const oppMs = clockOf(opp);
  // «Проверка хода» (CHE-44): только у участника, соперник ничего не видит, сервер не участвует.
  useMoveCheckGame(color ? game.id : null, moves, game.initialFen, color);
  const reviewScreen = useReviewScreen();
  const phone = usePhone();

  return (
    <AppShell
      playing={!over}
      phone={
        reviewOpen
          ? reviewScreen
          : {
              view: 'match',
              title: `${game.rated ? 'Рейтинговая' : 'С другом'} · ${timeControlText(game.timeControl)}`,
              leaveNote: over || !color ? undefined : game.timeControl ? 'Партия не остановится: часы продолжат идти.' : 'Партия не закончится, соперник будет ждать вашего хода.',
            }
      }
      board={
        <>
          <GameBoard orientation={orientation} />
          <ReviewBoardLayer />
        </>
      }
      banner={
        connection ? (
          <ReconnectBanner key={connection} text={connection} inPanel={socket === 'reconnecting' && !over} />
        ) : !over && !reviewOpen && viewPly !== null ? (
          <HistoryBanner />
        ) : firstMove ? (
          <FirstMoveNotice key={deadline} banner={firstMove} />
        ) : (
          rematchBanner && (
            <div className="banner play-banner" role="status" data-testid="rematch-banner">
              {rematchBanner}
            </div>
          )
        )
      }
      top={<Plate info={player(opp)} rated={game.rated} color={opp} presence={presence?.[opp] ?? 'offline'} active={!over && turn === opp} pos="top" ms={reviewOpen ? null : oppMs} running={running && turn === opp} material={material} />}
      bottom={
        <>
          <Plate info={player(me)} rated={game.rated} color={me} presence={presence?.[me] ?? 'offline'} active={!over && turn === me} pos="bottom" you ms={reviewOpen ? null : myMs} running={running && turn === me} material={material} />
          {!phone && !over && !reviewOpen && color && <ReactionBar onReact={onReact} />}
        </>
      }
      dim={resultShown || (!over && !reviewOpen && viewPly !== null)}
      overlay={resultShown && <OnlineResult color={color} />}
      panelLabel={reviewOpen ? 'Разбор партии' : 'Партия'}
      panel={
        reviewOpen ? (
          <OnlineReviewPanel color={color} />
        ) : (
          <GamePanel
            color={color}
            onReact={onReact}
            lowTime={!over && myMs !== null && myMs < LOW_TIME_MS && turn === me}
            clocks={myMs !== null && oppMs !== null && <SheetClocks theirs={oppMs} mine={myMs} turn={turn === me ? 'mine' : 'theirs'} running={running} />}
          />
        )
      }
    />
  );
}

function TakebackOfferNotice({
  oppName,
  startedAt,
  busy,
  onAccept,
  onDecline,
}: {
  oppName: string;
  startedAt: number | null;
  busy: boolean;
  onAccept: () => void;
  onDecline: () => void;
}) {
  const [leftMs, setLeftMs] = useState(TAKEBACK_TIMEOUT_MS);
  const declinedRef = useRef(false);
  useEffect(() => {
    declinedRef.current = false;
    const origin = startedAt ?? Date.now();
    const tick = () => {
      const left = Math.max(0, TAKEBACK_TIMEOUT_MS - (Date.now() - origin));
      setLeftMs(left);
      if (left === 0 && !declinedRef.current) {
        declinedRef.current = true;
        onDecline();
      }
    };
    tick();
    const id = window.setInterval(tick, 100);
    return () => window.clearInterval(id);
  }, [startedAt, onDecline]);
  const pct = Math.max(0, Math.min(100, (leftMs / TAKEBACK_TIMEOUT_MS) * 100));
  return (
    <div className="offer takeback-offer" role="region" aria-label="Запрос отмены хода" data-testid="takeback-offer">
      <p>{oppName} просит отменить ход</p>
      <div className="takeback-timer" aria-hidden>
        <i style={{ width: `${pct}%` }} />
      </div>
      <div className="row">
        <button type="button" className="btn gold" disabled={busy} onClick={onAccept}>
          Принять
        </button>
        <button type="button" className="btn" disabled={busy} onClick={onDecline}>
          Отклонить
        </button>
      </div>
    </div>
  );
}

/** Отправка эмоции с паузой 3 с между ними. */
function useReactionSend(onReact: (code: ReactionId) => void) {
  const [cooling, setCooling] = useState(false);
  const send = (code: ReactionId) => {
    if (cooling) return;
    onReact(code);
    setCooling(true);
    window.setTimeout(() => setCooling(false), 3000);
  };
  return { cooling, send };
}

function ReactionBar({ onReact }: { onReact: (code: ReactionId) => void }) {
  const { cooling, send } = useReactionSend(onReact);
  return (
    <div className="react-bar react-bar-bottom" role="group" aria-label="Реакции" data-testid="reaction-bar">
      {REACTION_IDS.map((id) => (
        <button key={id} type="button" className="react-chip" disabled={cooling} onClick={() => send(id)}>
          {REACTION_LABELS[id]}
        </button>
      ))}
    </div>
  );
}

function GamePanel({
  color,
  lowTime,
  clocks,
  onReact,
}: {
  color: Color | null;
  lowTime: boolean;
  /** Часы для меню «Ещё» на телефоне. */
  clocks: ReactNode;
  onReact: (code: ReactionId) => void;
}) {
  const game = useOnlineStore((s) => s.game)!;
  const moves = useOnlineStore((s) => s.moves);
  const phase = useOnlineStore((s) => s.phase);
  const takebackBusy = useOnlineStore((s) => s.takebackBusy);
  const takebackOfferAt = useOnlineStore((s) => s.takebackOfferAt);
  const checked = useCheckedSide();
  const me = color ?? 'w';
  const opp: Color = me === 'w' ? 'b' : 'w';
  const oppName = (opp === 'w' ? game.white : game.black)?.displayName || 'Соперник';
  const turn: Color = moves.length % 2 === 0 ? 'w' : 'b';
  const store = useOnlineStore.getState();
  const offerByOpp = game.drawOfferBy === opp;
  const offerByMe = game.drawOfferBy === me;
  const takebackByOpp = game.takebackOfferBy === opp;
  const takebackByMe = game.takebackOfferBy === me;
  const canTakeback =
    color !== null && moves.length >= (color === 'w' ? 1 : 2) && !takebackByMe && !takebackByOpp && !takebackBusy;
  const over = phase === 'over';
  const aborted = over && game.status === 'aborted';
  const resultClosed = useResultView((s) => s.closed) && over;
  const check = !over && color !== null && checked === turn && turn === me;
  const series = color ? getSeriesScore(game.id) : null;
  const controlBase = `${game.rated ? 'Рейтинговая' : 'С другом по ссылке'} · ${timeControlText(game.timeControl)}`;
  const control = series ? `${controlBase} · Серия ${formatSeriesScore(series.me, series.opp)}` : controlBase;

  useEffect(() => {
    if (!over || game.status !== 'finished' || !color || game.result === '*') return;
    recordSeriesResult(game.id, color, game.result);
    if (moves.length >= 3) {
      recordHistoryGame({
        id: game.id,
        mode: 'online',
        me: color,
        white: { name: game.white?.displayName || 'Белые', avatar: game.white?.avatar ?? 1 },
        black: { name: game.black?.displayName || 'Чёрные', avatar: game.black?.avatar ?? 2 },
        result: game.result,
        endReason: game.endReason,
        ucis: moves.map((m) => m.uci),
        initialFen: game.initialFen,
        meta: movesMeta(moves.length, timeControlText(game.timeControl)),
      });
    }
  }, [over, game, color, moves]);

  const viewPly = useHistoryView((s) => s.viewPly);
  const offline = useOnlineStore((s) => s.socket === 'reconnecting');
  const online = useOnlineStore((s) => s.socket === 'online');
  const phone = usePhone();
  const router = useRouter();
  const moveCheck = useMoveCheckAction(color, moves, game.initialFen);
  useOfflineArt(!phone && online && !over);
  const reaction = useReactionSend(onReact);
  const title = aborted ? resultText(game, color).title : over ? 'Партия окончена' : !color ? `Ход ${turn === 'w' ? 'белых' : 'чёрных'}` : turn === me ? 'Ваш ход' : 'Ход соперника';
  const drawOffer = offerByOpp && !over && (
    <DrawOfferNotice onAccept={() => void store.draw('accept')} onDecline={() => void store.draw('decline')} />
  );
  const takebackOffer = takebackByOpp && !over && (
    <TakebackOfferNotice
      oppName={oppName}
      startedAt={takebackOfferAt}
      busy={takebackBusy}
      onAccept={() => void store.takeback('accept')}
      onDecline={() => void store.takeback('decline')}
    />
  );
  const takebackWait = takebackByMe && !over && (
    <div className="offer" role="status" data-testid="takeback-wait">
      <p>Запрошена отмена хода — ждём ответа…</p>
      <div className="row">
        <button type="button" className="btn" disabled={takebackBusy} onClick={() => void store.takeback('cancel')}>
          Отменить запрос
        </button>
      </div>
    </div>
  );

  if (phone) {
    if (over) return null; // полоса и экран итога — PhoneEnd
    return (
      <PhoneMatch
        status={check ? `${title}. Шах! Защитите короля.` : lowTime ? `${title}. Осталось меньше 30 секунд` : title}
        sans={moves.map((m) => m.san)}
        check={color ? moveCheck : undefined}
        prompt={drawOffer || takebackOffer || takebackWait}
      >
        {color ? (
          <>
            <PhoneCheckButton check={moveCheck} />
            <PhoneBarButton
              icon={<DrawIcon />}
              label={offerByMe ? 'Предложено' : 'Ничья'}
              disabled={moves.length < 2 || offerByMe || offerByOpp}
              onClick={() => void store.draw('offer')}
            />
            <PhoneReaction cooling={reaction.cooling} onSend={reaction.send} />
            <PhoneMore onResign={() => void store.resign()} clocks={clocks}>
              {(close) =>
                !game.rated && (
                  <SheetItem
                    icon={<UndoIcon />}
                    label="Попросить отменить ход"
                    disabled={!canTakeback}
                    onClick={() => {
                      close();
                      void store.takeback('offer');
                    }}
                  />
                )
              }
            </PhoneMore>
          </>
        ) : (
          <>
            <PhoneBarButton icon={<FlipIcon size={24} />} label="Перевернуть" onClick={flipBoard} />
            <PhoneBarButton icon={<HomeIcon />} label="На главную" onClick={() => router.push('/')} />
          </>
        )}
      </PhoneMatch>
    );
  }

  return (
    <>
      <PanelBody>
        <MatchStatus
          turn={over ? me : turn}
          title={title}
          detail={aborted ? resultText(game, color).detail : check ? 'Шах! Защитите короля.' : lowTime ? 'Осталось меньше 30 секунд' : control}
          alert={check || lowTime}
        />
        {!over && offline && (
          <div className="wait offline-note" aria-hidden>
            <StateArt name="offline" />
            <div>
              <b>Соединение потеряно</b>
              <p>Переподключаемся сами. {game.timeControl ? 'Часы продолжают идти.' : 'Партия не пропадёт.'}</p>
            </div>
          </div>
        )}
        {drawOffer}
        {takebackOffer}
        {takebackWait}
        <MoveList
          sans={moves.map((m) => m.san)}
          activePly={viewPly}
          onSelectPly={over ? undefined : (p) => useHistoryView.getState().view(p, moves.length)}
        />
        {!over && color && <MoveCheckSlot side={color} moves={moves} initialFen={game.initialFen} />}
      </PanelBody>
      <PanelFoot>
        {!over && color ? (
          <div className="actions">
            {!game.rated && (
              <button
                type="button"
                className="btn"
                disabled={!canTakeback}
                onClick={() => void store.takeback('offer')}
              >
                Отменить
              </button>
            )}
            {/* До первых ходов обеих сторон ничья не нужна, а её предложение сдвинуло бы `updatedAt` — срок белых. */}
            {moves.length >= 2 && (
              <OfferDrawButton offer={offerByMe ? 'mine' : offerByOpp ? 'theirs' : null} onOffer={() => void store.draw('offer')} />
            )}
            <ResignButton onResign={() => void store.resign()} />
            <FlipBoardButton />
          </div>
        ) : (
          <div className={`actions${resultClosed ? '' : ' two'}`}>
            {resultClosed && <ShowResultButton />}
            <Link className="btn ghost" href="/">
              На главную
            </Link>
            <FlipBoardButton />
          </div>
        )}
      </PanelFoot>
    </>
  );
}

/** Карточка итога поверх доски: лента у победы и ничьей, у поражения и отмены — без ленты. */
function OnlineResult({ color }: { color: Color | null }) {
  const newMonster = useOnlineStore((s) => s.newMonster);
  const game = useOnlineStore((s) => s.game)!;
  const plies = useOnlineStore((s) => s.moves.length);
  const { title, detail } = resultText(game, color);
  const aborted = game.status === 'aborted';
  const ribbon = !aborted && title !== 'Вы проиграли';
  const inviteGone = aborted && (!game.white || !game.black);
  const canReview = useCanReview();
  const players = useOnlinePlayers(color);
  if (!aborted) {
    // Законченная партия: «Разобрать партию» (если есть разбор), ряд реванша, строка о разборе.
    // Короткая партия без разбора — главной становится «Реванш».
    return (
      <ResultCard
        title={title}
        ribbon={ribbon}
        detail={detail}
        meta={movesMeta(plies, timeControlText(game.timeControl))}
        summary={{ players, me: color, result: game.result, plies }}
        rematch={<PhoneRematch />}
        rating={
          color &&
          game.ratingChange && (
            <RatingResult
              change={game.ratingChange[color]}
              provisional={(color === 'w' ? game.white : game.black)?.ratingProvisional ?? false}
            />
          )
        }
      >
        {newMonster && <NewMonsterNote no={newMonster} />}
        <ReviewButton />
        <OnlineRematchRow primary={!canReview} />
        {color && <AddOpponent player={color === 'w' ? game.black : game.white} />}
        <ReviewNote />
      </ResultCard>
    );
  }
  return (
    <ResultCard
      title={title}
      ribbon={ribbon}
      detail={detail}
      meta={game.rated ? 'Рейтинг не изменился' : undefined}
    >
      {game.rated && color && game.timeControl ? (
        <NewRatedGame timeControl={game.timeControl} primary />
      ) : (
        <Link className="btn primary block" href="/play">
          {inviteGone ? 'Создать приглашение' : 'Новая партия'}
        </Link>
      )}
      <Link className="btn block" href="/">
        На главную
      </Link>
    </ResultCard>
  );
}

/** Игроки по цветам: свой ник и аватар — из профиля, соперника — из PlayerInfo. */
function useOnlinePlayers(color: Color | null): Record<Color, ReviewPlayer> {
  const game = useOnlineStore((s) => s.game)!;
  const mine = { name: useProfile((s) => s.displayName), avatar: useProfile((s) => s.avatar) };
  const player = (c: Color): ReviewPlayer => {
    if (c === color) return mine;
    const info = c === 'w' ? game.white : game.black;
    return { name: info?.displayName || 'Соперник', avatar: info?.avatar };
  };
  return { w: player('w'), b: player('b') };
}

/** Панель разбора онлайн-партии: свой ник — из профиля, соперника — из PlayerInfo + статус (CHE-117). */
function OnlineReviewPanel({ color }: { color: Color | null }) {
  const game = useOnlineStore((s) => s.game)!;
  const away = useOnlineStore((s) => s.opponentAway);
  const plies = useOnlineStore((s) => s.moves.length);
  const players = useOnlinePlayers(color);
  const oppStatus = (c: Color): string | null => {
    if (!color || c === color) return null;
    if (away) return away === 'gone' ? 'ушёл' : 'не на связи';
    if (game.rematchOfferBy === c) return 'ждёт реванша';
    return 'смотрит разбор';
  };
  return (
    <ReviewPanel
      players={{ w: { ...players.w, status: oppStatus('w') }, b: { ...players.b, status: oppStatus('b') } }}
      me={color}
      shareGameId={color ? game.id : null}
      meta={movesMeta(plies, timeControlText(game.timeControl))}
      ratingChange={game.ratingChange}
      actions={<OnlineRematchRow />}
    />
  );
}

/** Плашка онлайн-игрока и его часы. Свой ник и аватар — из localStorage, соперника — из PlayerInfo. */
export function Plate({
  info,
  color,
  presence,
  active,
  pos,
  you = false,
  rated = false,
  ms = null,
  running = false,
  material,
}: {
  info: PlayerInfo | null;
  color: Color;
  presence: PresenceStatus;
  active: boolean;
  pos: 'top' | 'bottom';
  you?: boolean;
  /** Рейтинговая партия: рейтинг после ника. */
  rated?: boolean;
  /** Остаток часов, мс; `null` — без лимита, часы скрыты. */
  ms?: number | null;
  /** Часы идут. */
  running?: boolean;
  /** Взятые фигуры и перевес; нет — не показываются. */
  material?: Material;
}) {
  const myName = useProfile((s) => s.displayName);
  const myAvatar = useProfile((s) => s.avatar);
  const emote = useOnlineStore((s) => s.reactions[color]?.code);
  const name = you ? myName : info?.displayName || 'Соперник';
  return (
    <>
      <PlayerPlate
        avatar={you ? myAvatar : info?.avatar}
        name={name}
        rating={rated && info ? info : undefined}
        tag={you ? 'Вы' : undefined}
        presence={you || !info ? undefined : presence}
        active={active}
        color={color}
        material={material}
        emote={emote}
        bubble={<EmoteBubble color={color} mine={you} />}
        testId={`plate-${pos}`}
        pos={pos}
        mine={you}
      >
        {/* Закрытое приглашение: соперника не было, «не в сети» говорить не о ком. */}
        {!you && !info && <span className="muted">Никто не вошёл</span>}
        {!you && info && presence !== 'online' && <span className="muted play-presence">{PRESENCE_TEXT[presence]}</span>}
      </PlayerPlate>
      {ms !== null && <Clock ms={ms} running={running} active={active} label={you ? 'Ваши часы' : 'Часы соперника'} />}
    </>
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

/**
 * Баннер связи: «Соединение потеряно…», «Соперник переподключается…».
 * `inPanel` — то же написано в панели: на широком экране баннер остаётся только скринридеру и не закрывает клетки (CHE-270).
 */
function ReconnectBanner({ text, inPanel }: { text: string; inPanel: boolean }) {
  return (
    <div className={`banner play-banner warn${inPanel ? ' in-panel' : ''}`} role="status">
      <span className="spin" aria-hidden />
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
    <div className={`banner play-banner ${banner.kind}`} role="status" data-testid="first-move-banner">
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
