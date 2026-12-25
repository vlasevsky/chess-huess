import { createGame, type ChessGame } from '@chess/chess-core';
import {
  isReactionId,
  type Color,
  type Game,
  type GameEvent,
  type InvitePreview,
  type Move,
  type PresenceStatus,
  type Profile,
  type ReactionId,
  type RematchAction,
  type TakebackAction,
} from '@chess/contract';
import { create } from 'zustand';
import { FRIEND_MONSTER, useAlbumStore } from '@/features/album/albumStore';
import { useQuestsStore } from '@/features/dailyQuests/questsStore';
import { syncProfile } from '@/features/profile/sync';
import { playEmoteSound } from '@/features/sound/sounds';
import { api, ApiRequestError } from './api';
import { noteServerNow, serverNow } from './clock';
import { emotesHiddenIn, hideEmotesIn } from './emotes';
import type { SocketStatus } from './socket';

export type Phase =
  | 'loading'
  /** Друг открыл ссылку: превью и кнопка «Принять вызов». */
  | 'invite'
  /** Создатель ждёт соперника. */
  | 'waiting'
  | 'playing'
  | 'over'
  | 'error';

export interface OnlineState {
  phase: Phase;
  gameId: string | null;
  code: string | null;
  me: Profile | null;
  game: Game | null;
  moves: Move[];
  preview: InvitePreview | null;
  /** Код для экрана ошибки: из контракта (not_found, already_full …) или причина закрытого приглашения (expired, cancelled). */
  error: string | null;
  /** Статус игроков из события `presence` (контракт §4, «Присутствие»); `null` — события ещё не было. */
  presence: { w: PresenceStatus; b: PresenceStatus } | null;
  /**
   * Соперник не на связи (CHE-290): `away` — пропал только что, ждём; `gone` — нет дольше `AWAY_MS`, считаем ушедшим.
   * По событиям `presence`; пока связи нет у нас самих — `null`: о сопернике ничего не известно.
   */
  opponentAway: 'away' | 'gone' | null;
  /** Моё предложение реванша снято: соперник не вернулся за `AWAY_MS`. */
  rematchExpired: boolean;
  /** Был ли соперник хотя бы раз в сети в этой партии (CHE-119: не показывать ложный баннер реконнекта при старте). */
  opponentSeenOnline: boolean;
  /**
   * Счётчик сверок с сервером (открытие, `GET` после реконнекта): ходы заменены целиком,
   * сцена ставит позицию мгновенно, без проигрывания пропущенных ходов (3D* §4).
   */
  synced: number;
  socket: SocketStatus;
  busy: boolean;
  /** Отменить приглашение не вышло: оно всё ещё действует, автор может повторить. */
  abortFailed: boolean;
  /** Ход отправлен, ждём ответа сервера. */
  sending: boolean;
  /** Запрос реванша летит на сервер: кнопки реванша неактивны. */
  rematchBusy: boolean;
  /** Запрос отмены хода летит на сервер (CHE-107). */
  takebackBusy: boolean;
  /** Сдача летит на сервер: второй запрос не уходит (CHE-267). */
  resignBusy: boolean;
  /** Когда пришёл запрос отмены хода (для 15-секундной полоски таймера, CHE-107). */
  takebackOfferAt: number | null;
  /**
   * Кто отказался от реванша (событие `rematch_declined`). После обновления вкладки `GET`
   * говорит только `rematchDeclined: true` — тогда `null`.
   */
  rematchDeclinedBy: Color | null;
  /** Последняя эмоция от каждой стороны (исчезает через 3 с, CHE-254). */
  reactions: { w: { code: ReactionId; at: number } | null; b: { code: ReactionId; at: number } | null };
  /** «Скрыть до конца партии»: эмоции соперника не видны и не звучат. */
  emotesHidden: boolean;
  /** Монстр, которого эта партия впервые открыла в альбоме (CHE-204). */
  newMonster: number | null;

  /** Партия с другом сыграна: открыть Ушастика. */
  playedWithFriend: () => void;
  /** Партия доиграна до конца: зачесть её в целях дня (CHE-213). */
  countForQuests: () => void;
  open: (gameId: string, code: string | null) => Promise<void>;
  /** Ещё раз с экрана ошибки: он остаётся на месте, пока ответа нет. */
  retry: () => Promise<void>;
  clearReaction: (by: Color, at: number) => void;
  /** Скрыть эмоции соперника до конца этой партии. На сервер ничего не уходит. */
  hideEmotes: () => void;
  join: () => Promise<void>;
  abort: () => Promise<void>;
  move: (uci: string) => Promise<void>;
  resign: () => Promise<void>;
  draw: (action: 'offer' | 'accept' | 'decline') => Promise<void>;
  takeback: (action: TakebackAction) => Promise<void>;
  /** Реванш в законченной партии (контракт §3): ответ — старая партия, новая — в `rematchGameId`. */
  rematch: (action: RematchAction) => Promise<void>;
  /** Соперник ушёл: срока у предложения на сервере нет, поэтому своё снимаем сами. */
  expireRematch: () => Promise<void>;
  resync: () => Promise<void>;
  handleEvent: (e: GameEvent) => void;
  setSocket: (s: SocketStatus) => void;
  reset: () => void;
}

const initial = {
  phase: 'loading' as Phase,
  gameId: null,
  code: null,
  me: null,
  game: null,
  moves: [],
  preview: null,
  error: null,
  presence: null as { w: PresenceStatus; b: PresenceStatus } | null,
  opponentAway: null as 'away' | 'gone' | null,
  rematchExpired: false,
  opponentSeenOnline: false,
  synced: 0,
  socket: 'connecting' as SocketStatus,
  busy: false,
  abortFailed: false,
  sending: false,
  newMonster: null as number | null,
  rematchBusy: false,
  takebackBusy: false,
  resignBusy: false,
  takebackOfferAt: null as number | null,
  rematchDeclinedBy: null as Color | null,
  reactions: { w: null, b: null } as { w: { code: ReactionId; at: number } | null; b: { code: ReactionId; at: number } | null },
  emotesHidden: false,
};

export function myColor(game: Game | null, me: Profile | null): Color | null {
  if (!game || !me) return null;
  if (game.whiteId === me.id) return 'w';
  if (game.blackId === me.id) return 'b';
  return null;
}

export function phaseOf(game: Game): Phase {
  if (game.status === 'waiting') return 'waiting';
  if (game.status === 'active') return 'playing';
  return 'over';
}

/** Правила для подсветки и проверки хода на клиенте: позиция по списку ходов. */
export function rulesFor(game: Game, moves: readonly Move[]): ChessGame {
  const g = createGame(game.initialFen);
  for (const m of moves) g.move(m.uci);
  return g;
}

function errorCode(e: unknown): string {
  return e instanceof ApiRequestError ? e.code : 'network';
}

/** Столько ждём пропавшего соперника. Как срок первого хода: дольше не ждёт и сама партия-реванш (контракт §3). */
export const AWAY_MS = 30_000;
let awayTimer: ReturnType<typeof setTimeout> | undefined;

/** Монотонный счётчик мутаций состояния: защищает свежие события/реванш от устаревшего `resync()`. */
let stateVersion = 0;
const bumpVersion = () => ++stateVersion;

/** Растёт при каждом открытии и уходе с партии: ответ на прежний запрос уже не про этот экран (CHE-266). */
let visit = 0;

/** Спрашивает сервер, что стоит за ссылкой: своя партия, действующий вызов или причина, почему войти нельзя. */
async function load(gameId: string, code: string | null): Promise<void> {
  const { getState, setState } = useOnlineStore;
  const mine = visit;
  const show = (next: Partial<OnlineState>) => {
    if (mine === visit) setState({ busy: false, error: null, ...next });
  };
  const fail = (error: string, preview: InvitePreview | null = null) => show({ phase: 'error', error, preview });
  try {
    const me = await api.me();
    // Ник и аватар из localStorage — на сервер до входа в партию, чтобы соперник их увидел.
    await syncProfile();
    try {
      const { game, moves } = await api.getGame(gameId);
      show({ me, game, moves, phase: phaseOf(game), synced: getState().synced + 1 });
    } catch (e) {
      if (errorCode(e) !== 'not_found') throw e;
      if (!code) return fail('foreign_game');
      // Не участник: показываем превью приглашения.
      const preview = await api.invite(gameId, code);
      if (preview.status === 'waiting') show({ me, phase: 'invite', preview });
      else fail(preview.status === 'aborted' ? (preview.closeReason ?? 'aborted') : 'already_full', preview);
    }
  } catch (e) {
    fail(errorCode(e));
  }
}

export const useOnlineStore = create<OnlineState>((set, get) => ({
  ...initial,

  playedWithFriend: () => {
    if (useAlbumStore.getState().unlock(FRIEND_MONSTER)) set({ newMonster: FRIEND_MONSTER });
  },

  countForQuests: () => {
    const { game, me } = get();
    const color = myColor(game, me);
    if (!game?.finishedAt || !color) return;
    // Время партии серверное, день — местный: переводим в часы устройства.
    const finishedAt = new Date(Date.now() - (serverNow() - Date.parse(game.finishedAt)));
    const won = game.result === (color === 'w' ? '1-0' : '0-1');
    useQuestsStore.getState().recordGame({ won, friend: !game.rated, finishedAt });
  },

  open: async (gameId, code) => {
    bumpVersion();
    visit++;
    clearTimeout(awayTimer);
    set({ ...initial, gameId, code, emotesHidden: emotesHiddenIn(gameId) });
    await load(gameId, code);
  },

  retry: async () => {
    const { gameId, code, phase, busy } = get();
    if (!gameId || phase !== 'error' || busy) return;
    set({ busy: true });
    await load(gameId, code);
  },

  join: async () => {
    const { gameId, code, busy } = get();
    if (!gameId || !code || busy) return;
    const mine = visit;
    set({ busy: true, error: null });
    try {
      const game = await api.join(gameId, code);
      if (mine !== visit) return;
      set({ game, moves: [], phase: phaseOf(game), busy: false });
      // Партия могла начаться раньше: ответ потерялся или вызов приняли в соседней вкладке.
      if (game.status !== 'waiting' && game.currentFen !== game.initialFen) void get().resync();
    } catch (e) {
      if (mine !== visit) return;
      const error = errorCode(e);
      // Нет связи — приглашение в силе, экран остаётся. Если ответ пропал после входа, повтор вернёт ту же партию (контракт §3).
      if (error === 'network') set({ error, busy: false });
      // Заняли, отменили или вышел срок — `join` отвечает одинаково, точную причину знает превью (контракт §3, «Вход»).
      else if (error === 'already_full') await load(gameId, code);
      else set({ phase: 'error', error, busy: false });
    }
  },

  abort: async () => {
    const { gameId } = get();
    if (!gameId) return;
    set({ busy: true, abortFailed: false });
    try {
      const game = await api.abort(gameId);
      if (get().gameId !== gameId) return;
      set({ game, phase: 'over', busy: false });
    } catch {
      // Друг успел войти, вышел срок или потерялся ответ — сверка это покажет. Иначе отмена не дошла.
      await get().resync();
      if (get().gameId === gameId) set({ busy: false, abortFailed: get().phase === 'waiting' });
    }
  },

  move: async (uci) => {
    const { gameId, game, moves } = get();
    if (!gameId || !game) return;
    const rules = rulesFor(game, moves);
    const local = rules.move(uci);
    if (!local) return;
    // Оптимистично: ход виден сразу, сервер подтверждает или откатываем через resync.
    const optimistic: Move = { ...local, gameId };
    set({
      moves: [...moves, optimistic],
      game: { ...game, currentFen: local.fenAfter, drawOfferBy: null, takebackOfferBy: null },
      takebackOfferAt: null,
      sending: true,
    });
    try {
      const res = await api.move(gameId, uci, local.ply);
      // Ушли из партии раньше ответа: на другом экране она не «идёт».
      if (get().gameId !== gameId) return;
      const cur = get().moves;
      set({
        game: res.game,
        moves: cur.length >= res.move.ply ? cur.map((m) => (m.ply === res.move.ply ? res.move : m)) : [...cur, res.move],
        phase: phaseOf(res.game),
        sending: false,
      });
    } catch {
      set({ sending: false });
      await get().resync();
    }
  },

  resign: async () => {
    const { gameId, resignBusy } = get();
    if (!gameId || resignBusy) return;
    set({ resignBusy: true });
    try {
      const game = await api.resign(gameId);
      if (get().gameId !== gameId) return;
      set({ game, phase: phaseOf(game) });
    } catch {
      await get().resync();
    } finally {
      set({ resignBusy: false });
    }
  },

  draw: async (action) => {
    const { gameId } = get();
    if (!gameId) return;
    try {
      const game = await api.draw(gameId, action);
      if (get().gameId !== gameId) return;
      set({ game, phase: phaseOf(game) });
    } catch {
      await get().resync();
    }
  },

  takeback: async (action) => {
    const { gameId, takebackBusy } = get();
    if (!gameId || takebackBusy) return;
    bumpVersion();
    set({ takebackBusy: true });
    try {
      const { game, moves } = await api.takeback(gameId, action);
      if (get().gameId !== gameId) return;
      bumpVersion();
      const accepted = action === 'accept' || (action === 'offer' && !game.takebackOfferBy);
      set({
        game,
        moves,
        phase: phaseOf(game),
        takebackBusy: false,
        takebackOfferAt: game.takebackOfferBy ? Date.now() : null,
        ...(accepted ? { synced: get().synced + 1 } : {}),
      });
    } catch {
      set({ takebackBusy: false });
      await get().resync();
    }
  },

  rematch: async (action) => {
    const { gameId, game, me, rematchBusy } = get();
    if (!gameId || !game || rematchBusy) return;
    bumpVersion();
    set({ rematchBusy: true });
    try {
      const next = await api.rematch(gameId, action);
      if (get().gameId !== gameId) return;
      bumpVersion();
      set({
        game: next,
        rematchBusy: false,
        ...(action === 'decline' && next.rematchDeclined ? { rematchDeclinedBy: myColor(next, me) } : {}),
      });
    } catch {
      // no_offer, rematch_declined и т. п.: состояние уже другое — сверяемся с сервером.
      set({ rematchBusy: false });
      await get().resync();
    }
  },

  expireRematch: async () => {
    const { game, me } = get();
    if (game?.status !== 'finished' || !game.rematchOfferBy || game.rematchOfferBy !== myColor(game, me)) return;
    await get().rematch('cancel');
    // Успел согласиться или вернуться — снимать нечего.
    if (get().opponentAway === 'gone' && get().game?.id === game.id && !get().game?.rematchOfferBy) set({ rematchExpired: true });
  },

  resync: async () => {
    const { gameId, phase } = get();
    if (!gameId || phase === 'invite' || phase === 'error' || phase === 'loading') return;
    const version = stateVersion;
    try {
      const { game, moves } = await api.getGame(gameId);
      // Пока летел GET, пришло более свежее событие или мутация (например, rematch/offer) — не затираем её.
      if (stateVersion !== version || get().gameId !== gameId) return;
      set({ game, moves, phase: phaseOf(game), synced: get().synced + 1 });
    } catch {
      // сеть: попробуем при следующем событии/переподключении
    }
  },

  clearReaction: (by, at) => {
    const cur = get().reactions[by];
    if (cur && cur.at === at) {
      set({ reactions: { ...get().reactions, [by]: null } });
    }
  },

  hideEmotes: () => {
    const { gameId, game, me, reactions } = get();
    const color = myColor(game, me);
    if (!gameId || !color) return;
    hideEmotesIn(gameId);
    set({ emotesHidden: true, reactions: { ...reactions, [color === 'w' ? 'b' : 'w']: null } });
  },

  handleEvent: (e) => {
    noteServerNow(e.serverNow);
    const { game, moves } = get();
    if (!game) return;
    // `presence`, `reaction` и `game_over` не сбрасывают версию ресинка.
    if (e.type !== 'presence' && e.type !== 'game_over' && e.type !== 'reaction') bumpVersion();
    switch (e.type) {
      case 'reaction': {
        // Незнакомый код — сервер новее этой вкладки (контракт §4, «Эмоции»).
        if (!isReactionId(e.code)) return;
        if (get().emotesHidden && e.by !== myColor(game, get().me)) return;
        playEmoteSound(e.code);
        const at = Date.now();
        set({ reactions: { ...get().reactions, [e.by]: { code: e.code, at } } });
        return;
      }
      case 'move': {
        if (e.move.ply <= moves.length) return; // свой ход уже применён оптимистично
        if (e.move.ply !== moves.length + 1) {
          void get().resync();
          return;
        }
        const next = { ...game, ...e.game, drawOfferBy: null, takebackOfferBy: null };
        set({ moves: [...moves, e.move], game: next, phase: phaseOf(next), takebackOfferAt: null });
        return;
      }
      case 'joined':
      case 'game_over':
        set({ game: e.game, phase: phaseOf(e.game), takebackOfferAt: null });
        if (e.type === 'game_over') void get().resync();
        return;
      case 'draw_offer':
        set({ game: { ...game, drawOfferBy: e.by } });
        return;
      case 'draw_declined':
        set({ game: { ...game, drawOfferBy: null } });
        return;
      case 'takeback_offer':
        set({ game: { ...game, takebackOfferBy: e.by }, takebackOfferAt: Date.now() });
        return;
      case 'takeback_cancelled':
      case 'takeback_declined':
        set({ game: { ...game, takebackOfferBy: null }, takebackOfferAt: null });
        return;
      case 'takeback':
        set({
          game: e.game,
          moves: e.moves,
          phase: phaseOf(e.game),
          synced: get().synced + 1,
          takebackOfferAt: null,
        });
        return;
      case 'presence': {
        const me = myColor(game, get().me);
        const opp = me ? (me === 'w' ? 'b' : 'w') : null;
        const seen = get().opponentSeenOnline || (opp !== null && e.status[opp] !== 'offline');
        set({ presence: e.status, opponentSeenOnline: seen });
        if (opp !== null && e.status[opp] !== 'offline') {
          clearTimeout(awayTimer);
          set({ opponentAway: null, rematchExpired: false });
        } else if (opp !== null && get().opponentAway === null) {
          clearTimeout(awayTimer);
          set({ opponentAway: 'away' });
          awayTimer = setTimeout(() => {
            set({ opponentAway: 'gone' });
            void get().expireRematch();
          }, AWAY_MS);
        }
        return;
      }
      case 'rematch_offer':
        set({ game: { ...game, rematchOfferBy: e.by } });
        return;
      case 'rematch_cancelled':
        set({ game: { ...game, rematchOfferBy: null } });
        return;
      case 'rematch_declined':
        set({ game: { ...game, rematchOfferBy: null, rematchDeclined: true }, rematchDeclinedBy: e.by });
        return;
      case 'rematch':
        // Экран партии сам уходит на `/play/{gameId}` по `rematchGameId`.
        set({ game: { ...game, rematchGameId: e.gameId, rematchOfferBy: null } });
        return;
    }
  },

  setSocket: (socket) => {
    if (socket === 'online') return set({ socket });
    clearTimeout(awayTimer);
    set({ socket, opponentAway: null });
  },
  reset: () => {
    bumpVersion();
    visit++;
    clearTimeout(awayTimer);
    set(initial);
  },
}));
