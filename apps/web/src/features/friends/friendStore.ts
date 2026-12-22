import type { Challenge, CreateChallengeRequest, FriendAction, FriendsState, PlayerEvent, UUID } from '@chess/contract';
import { create } from 'zustand';
import { api, errorCode } from '@/features/online/api';
import { noteServerNow } from '@/features/online/clock';
import { useOnlineStore } from '@/features/online/onlineStore';
import { subscribePlayer, type SocketStatus } from '@/features/online/socket';

/**
 * Друзья, заявки и вызовы на всём сайте (контракт §3 «Друзья», §4 «Личный канал»). Источник истины — сервер:
 * событие говорит только «изменилось», список перечитывается целиком. Поэтому ответ в одной вкладке сам
 * убирает уведомление в остальных, а обрыв связи ничего не теряет.
 */

/** Чем закончился мой вызов, если партия не открылась сама. */
export interface Notice {
  id: UUID;
  name: string;
  kind: 'accepted' | 'declined' | 'expired';
  gameId: UUID | null;
}

export interface FriendsStore {
  playerId: UUID | null;
  status: 'idle' | 'loading' | 'ready' | 'error';
  data: FriendsState;
  notices: Notice[];
  /** Партия, которую эта вкладка должна открыть; переходит `FriendsHost`. */
  openGame: UUID | null;
  refresh: () => Promise<void>;
  act: (playerId: UUID, action: FriendAction) => Promise<void>;
  challenge: (req: CreateChallengeRequest) => Promise<void>;
  accept: (id: UUID) => Promise<void>;
  /** Отклонить чужой вызов или отозвать свой. */
  dismiss: (challenge: Challenge) => Promise<void>;
  handleEvent: (e: PlayerEvent) => void;
  closeNotice: (id: UUID) => void;
  gameOpened: () => void;
}

export const NO_FRIENDS: FriendsState = { friends: [], incoming: [], outgoing: [], blocked: [], challenges: [] };

/** Вызовы, отправленные из этой вкладки: партию открывает она, соседние только сообщают. Переживает обновление. */
const SENT_KEY = 'chess.challenges';
const readSent = (): UUID[] => {
  try {
    return JSON.parse(sessionStorage.getItem(SENT_KEY) ?? '[]') as UUID[];
  } catch {
    return [];
  }
};
let sent: UUID[] = [];
const writeSent = (ids: UUID[]) => {
  sent = ids;
  sessionStorage.setItem(SENT_KEY, JSON.stringify(ids));
};

/** Растёт с каждым ответом на действие и событием: `GET`, начатый раньше, уже устарел. */
let version = 0;
let reading: Promise<void> | null = null;
/** Пока читали, попросили перечитать ещё раз. */
let again = false;
/** Вызовы, о которых эта вкладка уже всё знает: событие пришло или игрок сам их закрыл. */
let settled = new Set<UUID>();
/** Принятые вызовы, о которых уже сообщили: про один и тот же говорят и событие, и `checkMissed`. */
let opened = new Set<UUID>();

const blank = {
  playerId: null,
  status: 'idle' as const,
  data: NO_FRIENDS,
  notices: [] as Notice[],
  openGame: null,
};

const inOnlineGame = () => useOnlineStore.getState().phase === 'playing';

export const useFriends = create<FriendsStore>((set, get) => {
  const addNotice = (n: Notice) => set((s) => ({ notices: [...s.notices.filter((x) => x.id !== n.id), n] }));

  /** Мой вызов приняли: открывает партию вкладка, которая его отправила, и только если там не идёт другая. */
  const myChallengeAccepted = (c: Challenge, gameId: UUID) => {
    if (opened.has(c.id)) return;
    opened.add(c.id);
    const here = sent.includes(c.id);
    writeSent(sent.filter((id) => id !== c.id));
    if (here && !inOnlineGame()) set({ openGame: gameId });
    else addNotice({ id: c.id, name: c.to.displayName, kind: 'accepted', gameId });
  };

  /** Вызов пропал, а события не было (обрыв связи): партия, если её начали, носит `id` вызова. */
  const checkMissed = async (c: Challenge, playerId: UUID) => {
    settled.add(c.id);
    try {
      const { game } = await api.getGame(c.id);
      if (get().playerId === playerId && game.status === 'active') myChallengeAccepted(c, game.id);
    } catch {
      // Партии нет: вызов отклонили, отозвали или он истёк.
    }
  };

  const apply = (data: FriendsState) => {
    const { data: before, playerId } = get();
    const alive = new Set(data.challenges.map((c) => c.id));
    set({ data, status: 'ready' });
    for (const c of before.challenges) {
      if (playerId && c.from.id === playerId && !alive.has(c.id) && !settled.has(c.id)) void checkMissed(c, playerId);
    }
  };

  const read = async () => {
    const playerId = get().playerId;
    let seen: number;
    do {
      again = false;
      seen = version;
      try {
        const data = await api.friends();
        if (get().playerId !== playerId) return;
        if (seen === version) apply(data);
      } catch (e) {
        if (get().playerId !== playerId) return;
        console.warn('Друзья не загружены', e);
        // Уже показанный список не прячем: его обновит следующее событие или переподключение.
        if (get().status !== 'ready') set({ status: 'error' });
        return;
      }
    } while (again || seen !== version);
  };

  return {
    ...blank,

    refresh: async () => {
      if (!get().playerId) return;
      again = true;
      if (!reading) {
        const mine: Promise<void> = read().finally(() => {
          if (reading !== mine) return;
          reading = null;
          if (again) void get().refresh();
        });
        reading = mine;
      }
      return reading;
    },

    act: async (playerId, action) => {
      const me = get().playerId;
      try {
        const data = await api.friendAction(playerId, action);
        if (get().playerId !== me) return;
        version++;
        apply(data);
      } catch (e) {
        // Список на экране устарел: заявку отозвали, игрок закрылся.
        if (errorCode(e) !== 'network') void get().refresh();
        throw e;
      }
    },

    challenge: async (req) => {
      try {
        const c = await api.challenge(req);
        writeSent([...sent.slice(-9), c.id]);
        version++;
        set((s) => ({
          data: { ...s.data, challenges: [c, ...s.data.challenges.filter((x) => x.id !== c.id)] },
          notices: s.notices.filter((n) => n.kind === 'accepted'),
        }));
      } catch (e) {
        if (errorCode(e) !== 'network') void get().refresh();
        throw e;
      }
    },

    accept: async (id) => {
      settled.add(id);
      try {
        const { gameId } = await api.answerChallenge(id, 'accept');
        drop(id);
        if (gameId) set({ openGame: gameId });
      } catch (e) {
        if (errorCode(e) !== 'network') void get().refresh();
        throw e;
      }
    },

    dismiss: async (c) => {
      const mine = c.from.id === get().playerId;
      settled.add(c.id);
      try {
        await api.answerChallenge(c.id, mine ? 'cancel' : 'decline');
        drop(c.id);
      } catch (e) {
        // `not_found` — уже закрыт, этого и хотели. Но мой вызов могли успеть принять.
        if (errorCode(e) !== 'not_found') {
          settled.delete(c.id);
          throw e;
        }
        if (mine) settled.delete(c.id);
        void get().refresh();
      }
    },

    handleEvent: (e) => {
      noteServerNow(e.serverNow);
      switch (e.type) {
        case 'friends_changed':
          void get().refresh();
          return;
        case 'friend_online':
          version++;
          set((s) => ({
            data: {
              ...s.data,
              friends: s.data.friends.map((f) => (f.player.id === e.playerId ? { ...f, online: e.online } : f)),
            },
          }));
          if (reading) void get().refresh();
          return;
        case 'challenge_closed': {
          const { data, playerId } = get();
          const c = data.challenges.find((x) => x.id === e.challengeId);
          const known = settled.has(e.challengeId);
          settled.add(e.challengeId);
          drop(e.challengeId);
          if (!c || c.from.id !== playerId) return;
          // Приняли в тот же миг, когда я отзывал: партия важнее.
          if (e.reason === 'accepted' && e.gameId) myChallengeAccepted(c, e.gameId);
          else if (known) return;
          else if (e.reason === 'declined' || e.reason === 'expired') {
            addNotice({ id: c.id, name: c.to.displayName, kind: e.reason, gameId: null });
          }
          return;
        }
      }
    },

    closeNotice: (id) => set((s) => ({ notices: s.notices.filter((n) => n.id !== id) })),
    gameOpened: () => set({ openGame: null }),
  };

  function drop(id: UUID) {
    version++;
    set((s) => ({ data: { ...s.data, challenges: s.data.challenges.filter((c) => c.id !== id) } }));
  }
});

interface ChannelHandlers {
  onEvent: (e: PlayerEvent) => void;
  onStatus: (s: SocketStatus) => void;
  onConnected: () => void;
}

/** Сколько ждём перед повтором, если список не загрузился при входе. */
const RETRY_MS = [3_000, 10_000, 30_000, 60_000];

/**
 * Личный канал аккаунта, пока открыт сайт. Канал открывается, только когда сервер отдал список: старый сервер
 * без друзей не нужно просить о подписке снова и снова. `also` — кому ещё нужен тот же канал (поиск соперника).
 */
export function startFriends(playerId: UUID, also?: ChannelHandlers): () => void {
  version++;
  reading = null;
  sent = readSent();
  settled = new Set();
  opened = new Set();
  useFriends.setState({ ...blank, playerId, status: 'loading' });
  let socket: { close: () => void } | null = null;
  let timer: number | undefined;
  let stopped = false;

  const begin = async (attempt: number) => {
    await useFriends.getState().refresh();
    if (stopped) return;
    if (useFriends.getState().status !== 'ready') {
      timer = window.setTimeout(() => void begin(attempt + 1), RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)]);
      return;
    }
    socket = subscribePlayer(playerId, {
      onEvent: (e) => {
        useFriends.getState().handleEvent(e);
        also?.onEvent(e);
      },
      onStatus: (s) => also?.onStatus(s),
      onConnected: () => {
        void useFriends.getState().refresh();
        also?.onConnected();
      },
    });
  };
  void begin(0);

  return () => {
    stopped = true;
    window.clearTimeout(timer);
    socket?.close();
    version++;
    reading = null;
    useFriends.setState(blank);
  };
}

/** Кто этот игрок мне — по списку; `null`, пока список не загружен. */
export function relationOf(s: Pick<FriendsStore, 'data' | 'status' | 'playerId'>, id: UUID) {
  if (s.status !== 'ready') return null;
  const { friends, incoming, outgoing, blocked } = s.data;
  if (id === s.playerId) return 'self';
  if (blocked.some((p) => p.id === id)) return 'blocked';
  if (friends.some((f) => f.player.id === id)) return 'friend';
  if (incoming.some((r) => r.player.id === id)) return 'incoming';
  if (outgoing.some((r) => r.player.id === id)) return 'outgoing';
  return 'none';
}
