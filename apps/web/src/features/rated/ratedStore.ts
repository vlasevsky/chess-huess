import { RATED_TIME_CONTROLS, timeControlLabel, type MatchSearch, type PlayerEvent, type SearchState, type SearchWindow, type TimeControl, type UUID } from '@chess/contract';
import { create } from 'zustand';
import type { Preset } from '@/features/local/clock';
import { api, errorCode } from '@/features/online/api';
import { useOnlineStore } from '@/features/online/onlineStore';
import type { SocketStatus } from '@/features/online/socket';
import { usableWindow } from './rating';

/**
 * Рейтинговая игра на всём сайте (контракт §3 «Рейтинговая игра», docs/design/rated.md): включён ли режим,
 * идущий поиск и найденная партия. Поиск живёт на сервере, поэтому обновление страницы и вторая вкладка
 * видят тот же самый.
 */

/** 3+2, 5+0, 10+0. */
export const RATED_PRESETS: readonly Preset[] = RATED_TIME_CONTROLS.map((tc) => ({
  id: timeControlLabel(tc),
  label: timeControlLabel(tc),
  timeControl: tc,
}));

/** localStorage: режим был включён при прошлом заходе — карточка на главной не появляется с задержкой. */
const ENABLED_KEY = 'chess.rated';
/** localStorage: когда поиск отменил сам игрок. По нему соседняя вкладка отличает отмену от сбоя. */
const CANCELLED_KEY = 'chess.search.cancelled';
const CANCELLED_MS = 10_000;

export interface RatedStore {
  enabled: boolean;
  /** Правило окна поиска с сервера; `null` — неизвестно, диапазон не показываем. */
  searchWindow: SearchWindow | null;
  /** Аккаунт, чей поиск здесь показан. */
  playerId: UUID | null;
  search: MatchSearch | null;
  /** Моя идущая рейтинговая партия, которую эта вкладка сама не открыла. */
  gameId: UUID | null;
  /** Партия, которую эта вкладка должна открыть; переходит `FriendsHost`. */
  openGame: UUID | null;
  /** Поиск снял сервер. */
  interrupted: boolean;
  /** Личный канал оборвался: сообщение о сопернике придёт после переподключения. */
  offline: boolean;
  busy: boolean;
  /** Отмена поиска ушла на сервер и ещё не подтверждена. */
  cancelling: boolean;
  error: string | null;
  /** `false` — сервер не ответил, стоит спросить ещё раз (`useRatedEnabled`). */
  loadConfig: () => Promise<boolean>;
  refresh: () => Promise<void>;
  start: (timeControl: TimeControl) => Promise<void>;
  cancel: () => Promise<void>;
  handleEvent: (e: PlayerEvent) => void;
  setSocket: (s: SocketStatus) => void;
  gameOpened: () => void;
  /** Партия закончилась или уже открыта: звать в неё больше не нужно. */
  forgetGame: (id: UUID) => void;
  clearError: () => void;
}

const blank = {
  playerId: null as UUID | null,
  search: null as MatchSearch | null,
  gameId: null as UUID | null,
  openGame: null as UUID | null,
  interrupted: false,
  offline: false,
  busy: false,
  cancelling: false,
  error: null as string | null,
};

/** Растёт с каждым ответом на действие и событием: `GET`, начатый раньше, уже устарел. */
let version = 0;

/** Поиск идёт, пока сервер не подтвердил отмену. */
const CANCEL_ERROR = 'Сервер не подтвердил отмену, поиск ещё идёт. Нажмите «Отменить поиск» ещё раз.';

const START_ERRORS: Record<string, string> = {
  rated_disabled: 'Рейтинговая игра сейчас выключена.',
  network: 'Сервер недоступен. Проверьте интернет и нажмите «Повторить».',
};

export const useRated = create<RatedStore>((set, get) => {
  const apply = (s: SearchState) => {
    const before = get();
    version++;
    if (s.gameId) {
      found(s.gameId);
      return;
    }
    const lost = before.search !== null && s.search === null && !cancelledByPlayer() && !inOnlineGame();
    // Поиск появился или исчез — прошлая ошибка «не начался» или «не отменился» уже неправда.
    const changed = (before.search === null) !== (s.search === null);
    set({ search: s.search, gameId: null, interrupted: s.search ? false : before.interrupted || lost, ...(changed ? { error: null } : {}) });
  };

  /** Ждали соперника в этой вкладке — открываем партию сразу; иначе предлагаем кнопку. */
  const found = (gameId: UUID) => {
    version++;
    // Быстрый соперник: событие обгоняет ответ на начатый поиск.
    const { search, busy, cancelling } = get();
    const waited = search !== null || (busy && !cancelling);
    const open = waited && document.visibilityState === 'visible' && !inOnlineGame();
    set({ search: null, interrupted: false, error: null, gameId, openGame: open ? gameId : get().openGame });
  };

  return {
    ...blank,
    enabled: false,
    searchWindow: null,

    loadConfig: async () => {
      if (localStorage.getItem(ENABLED_KEY)) set({ enabled: true });
      try {
        const { rated, searchWindow } = await api.config();
        set({ enabled: rated === true, searchWindow: usableWindow(searchWindow) });
        if (rated === true) localStorage.setItem(ENABLED_KEY, '1');
        else localStorage.removeItem(ENABLED_KEY);
        return true;
      } catch (e) {
        // Нет связи — верим прошлому ответу. Старый сервер о режиме не знает, значит, его нет.
        if (errorCode(e) === 'network') return false;
        set({ enabled: false, searchWindow: null });
        return true;
      }
    },

    refresh: async () => {
      const { playerId } = get();
      if (!playerId) return;
      const seen = version;
      try {
        const s = await api.search();
        if (get().playerId !== playerId) return;
        if (seen === version) apply(s);
        else void get().refresh();
      } catch (e) {
        console.warn('Поиск соперника не прочитан', e);
      }
    },

    start: async (timeControl) => {
      if (get().busy) return;
      const { playerId } = get();
      const seen = version;
      set({ busy: true, error: null, interrupted: false });
      try {
        localStorage.removeItem(CANCELLED_KEY);
        const s = await api.startSearch(timeControl);
        if (get().playerId !== playerId) return;
        // Пока летел ответ, поиск уже нашёл соперника или его сняли в другой вкладке: ответ устарел.
        if (seen !== version) {
          await get().refresh();
          return;
        }
        // Партия уже идёт (начал в другой вкладке): игрок просил играть — открываем её.
        if (s.gameId && !inOnlineGame()) set({ openGame: s.gameId });
        apply(s);
      } catch (e) {
        if (get().playerId !== playerId) return;
        const code = errorCode(e);
        if (code === 'rated_disabled') set({ enabled: false });
        set({ error: START_ERRORS[code] ?? (e as Error).message });
        // Потерялся только ответ — поиск на сервере уже идёт, показываем его.
        if (code === 'network') void get().refresh();
      } finally {
        if (get().playerId === playerId) set({ busy: false });
      }
    },

    cancel: async () => {
      if (get().busy) return;
      const { playerId } = get();
      set({ busy: true, cancelling: true, error: null });
      localStorage.setItem(CANCELLED_KEY, String(Date.now()));
      try {
        const s = await api.cancelSearch();
        if (get().playerId === playerId) apply(s);
      } catch {
        if (get().playerId === playerId) set({ error: CANCEL_ERROR });
      } finally {
        if (get().playerId === playerId) set({ busy: false, cancelling: false });
      }
    },

    handleEvent: (e) => {
      if (e.type === 'match_found') found(e.gameId);
      else if (e.type === 'search_changed') {
        version++;
        void get().refresh();
      }
    },

    setSocket: (s) => set({ offline: s === 'reconnecting' }),
    gameOpened: () => set({ openGame: null }),
    forgetGame: (id) => {
      if (get().gameId === id) set({ gameId: null });
    },
    clearError: () => set({ error: null, interrupted: false }),
  };
});

const inOnlineGame = () => useOnlineStore.getState().phase === 'playing';

const cancelledByPlayer = () => Date.now() - Number(localStorage.getItem(CANCELLED_KEY) ?? 0) < CANCELLED_MS;

/** Поиск этого аккаунта. Читать его начнём, когда откроется личный канал. */
export function startRated(playerId: UUID): () => void {
  version++;
  useRated.setState({ ...blank, playerId });
  return () => {
    version++;
    useRated.setState(blank);
  };
}
