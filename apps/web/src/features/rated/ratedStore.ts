import { RATED_TIME_CONTROLS, timeControlLabel, type MatchSearch, type PlayerEvent, type SearchState, type SearchWindow, type TimeControl, type UUID } from '@chess/contract';
import { create } from 'zustand';
import type { Preset } from '@/features/game/clock';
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

/** localStorage: был ли режим при прошлом заходе, `1` или `0`, — карточка на главной не ждёт ответа. */
const ENABLED_KEY = 'chess.rated';
/** localStorage: когда поиск отменил сам игрок. По нему соседняя вкладка отличает отмену от сбоя. */
const CANCELLED_KEY = 'chess.search.cancelled';
const CANCELLED_MS = 10_000;

export interface RatedStore {
  enabled: boolean;
  /** Знаем ли, есть ли режим: ждём первого ответа, знаем, сервер не ответил (CHE-266). */
  config: 'loading' | 'ready' | 'offline';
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
  /** Игрок попросил отменить поиск, сервер ещё не подтвердил: найденная партия сама не открывается (CHE-266). */
  cancelWanted: boolean;
  /** Соперник нашёлся раньше, чем дошла отмена. */
  foundLate: boolean;
  /** Личный канал оборвался: сообщение о сопернике придёт после переподключения. */
  offline: boolean;
  busy: boolean;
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
  cancelWanted: false,
  foundLate: false,
  offline: false,
  busy: false,
  error: null as string | null,
};

/** Растёт с каждым ответом на действие и событием: `GET`, начатый раньше, уже устарел. */
let version = 0;

const START_ERRORS: Record<string, string> = {
  // Текст ошибки с сервера английский: свой есть на каждый код, который отдаёт поиск.
  forbidden: 'Нужен аккаунт. Войдите или создайте его.',
  invalid_params: 'Такое время для рейтинговой игры недоступно.',
  too_many_requests: 'Слишком много попыток. Попробуйте чуть позже.',
  conflict: 'Поиск уже изменился. Попробуйте ещё раз.',
  internal_error: 'Что-то пошло не так. Попробуйте ещё раз.',
  rated_disabled: 'Рейтинговая игра сейчас выключена.',
  network: 'Сервер недоступен. Проверьте интернет и попробуйте ещё раз.',
};

const CANCEL_ERRORS = {
  network: 'Сервер не подтвердил отмену. Отменим сами, когда вернётся связь.',
  other: 'Не удалось отменить поиск. Попробуйте ещё раз.',
};

export const useRated = create<RatedStore>((set, get) => {
  const apply = (s: SearchState) => {
    const before = get();
    version++;
    if (s.gameId) {
      found(s.gameId);
      return;
    }
    const lost = before.search !== null && s.search === null && !before.cancelWanted && !cancelledByPlayer() && !inOnlineGame();
    set({
      search: s.search,
      gameId: null,
      foundLate: false,
      interrupted: s.search ? false : before.interrupted || lost,
      cancelWanted: s.search !== null && before.cancelWanted,
      // Поиск всё-таки начался или уже снят: прежняя ошибка неправда.
      error: (s.search === null) === (before.search === null) ? before.error : null,
    });
  };

  /** Ждали соперника в этой вкладке — открываем партию сразу; отменяли поиск или не ждали — предлагаем кнопку. */
  const found = (gameId: UUID) => {
    version++;
    const { search, cancelWanted } = get();
    const waited = search !== null;
    const open = waited && !cancelWanted && document.visibilityState === 'visible' && !inOnlineGame();
    set({
      search: null,
      interrupted: false,
      cancelWanted: false,
      foundLate: cancelWanted || (get().foundLate && get().gameId === gameId),
      error: null,
      gameId,
      openGame: open ? gameId : get().openGame,
    });
  };

  return {
    ...blank,
    enabled: false,
    config: 'loading',
    searchWindow: null,

    loadConfig: async () => {
      const last = localStorage.getItem(ENABLED_KEY);
      if (last) set({ enabled: last === '1', config: 'ready' });
      try {
        const { rated, searchWindow } = await api.config();
        set({ enabled: rated === true, config: 'ready', searchWindow: usableWindow(searchWindow) });
        localStorage.setItem(ENABLED_KEY, rated === true ? '1' : '0');
        return true;
      } catch (e) {
        // Нет связи — верим прошлому ответу. Старый сервер о режиме не знает, значит, его нет.
        if (errorCode(e) === 'network') {
          if (!last) set({ config: 'offline' });
          return false;
        }
        set({ enabled: false, config: 'ready', searchWindow: null });
        return true;
      }
    },

    refresh: async () => {
      const { playerId, cancelWanted, search, busy } = get();
      if (!playerId) return;
      // Отмена не дошла: сначала она, а не чтение того же поиска.
      if (cancelWanted && search && !busy) return get().cancel();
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
      set({ busy: true, error: null, interrupted: false, cancelWanted: false });
      try {
        localStorage.removeItem(CANCELLED_KEY);
        const s = await api.startSearch(timeControl);
        if (get().playerId !== playerId) return;
        // Партия уже идёт (начал в другой вкладке): игрок просил играть — открываем её.
        if (s.gameId && !inOnlineGame()) set({ openGame: s.gameId });
        apply(s);
      } catch (e) {
        if (get().playerId !== playerId) return;
        const code = errorCode(e);
        if (code === 'rated_disabled') set({ enabled: false });
        set({ error: START_ERRORS[code] ?? (e as Error).message });
        // Мог пропасть только ответ, а поиск на сервере уже идёт: спрашиваем. Идёт — панель поиска откроется сама.
        if (code === 'network') void get().refresh();
      } finally {
        set({ busy: false });
      }
    },

    cancel: async () => {
      if (get().busy) return;
      const { playerId } = get();
      set({ busy: true, cancelWanted: true, error: null });
      localStorage.setItem(CANCELLED_KEY, String(Date.now()));
      try {
        const s = await api.cancelSearch();
        if (get().playerId !== playerId) return;
        // Ответ мог идти долго: соседняя вкладка узнаёт об отмене от сервера только сейчас.
        localStorage.setItem(CANCELLED_KEY, String(Date.now()));
        apply(s);
      } catch (e) {
        if (get().playerId !== playerId || !get().search) return;
        const network = errorCode(e) === 'network';
        set({ cancelWanted: network, error: network ? CANCEL_ERRORS.network : CANCEL_ERRORS.other });
      } finally {
        set({ busy: false });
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
      if (get().gameId === id) set({ gameId: null, foundLate: false });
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
