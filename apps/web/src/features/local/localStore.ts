import { createGame, type ChessGame } from '@chess/chess-core';
import type { AvatarId, Color, EndReason, GameResult } from '@chess/contract';
import { create } from 'zustand';
import { newGameId } from '@/features/game/gameId';
import { saveLastGame } from '@/features/home/lastGame';
import { localResultText } from './texts';
import {
  afterMove,
  DEFAULT_PRESET,
  flagged,
  flagResult,
  presetById,
  startClock,
  stopClock,
  type Clock,
  type PresetId,
} from './clock';

/** setup — экран выбора таймера; playing — партия; over — итог поверх доски. */
export type LocalPhase = 'setup' | 'playing' | 'over';

export interface LocalMove {
  uci: string;
  san: string;
}

/** Аватарки «Вдвоём»: три на выбор, а не весь альбом (там есть ещё не открытые монстры). */
export const LOCAL_AVATARS: readonly AvatarId[] = [1, 2, 3];

export interface LocalPlayer {
  name: string;
  avatar: AvatarId;
}

export const DEFAULT_LOCAL_PLAYERS: Record<Color, LocalPlayer> = {
  w: { name: 'Игрок 1', avatar: 1 },
  b: { name: 'Игрок 2', avatar: 2 },
};

export interface LocalState {
  phase: LocalPhase;
  /** Id партии на этом устройстве: ключ счётчиков «Проверки хода» (CHE-44). Новый на каждую партию. */
  gameId: string;
  preset: PresetId;
  moves: LocalMove[];
  clock: Clock | null;
  result: GameResult;
  endReason: EndReason | null;
  /** Сторона, у которой упал флаг (для подписи ничьей по времени). */
  flaggedSide: Color | null;
  /** Сколько раз отменяли ход в этой партии (CHE-106). */
  takebacks: number;
  /** Имена и аватарки двух игроков (CHE-130). */
  players: Record<Color, LocalPlayer>;
  /** localStorage уже прочитан (до этого экран настройки не показываем, чтобы не мигал). */
  loaded: boolean;

  setPreset: (preset: PresetId) => void;
  setPlayer: (color: Color, patch: Partial<LocalPlayer>) => void;
  start: (preset?: PresetId, now?: number) => void;
  /** Реванш: новая партия с тем же таймером, цвета не меняются (контракт §3). */
  rematch: (now?: number) => void;
  /** Ход стороны, чья очередь. false — нелегальный ход или партия уже кончилась (в т.ч. по флагу). */
  move: (uci: string, now?: number) => boolean;
  /** Отмена последнего полухода (CHE-106); часы не откатываются. */
  takeback: (now?: number) => boolean;
  /** Проверка флага (зовёт тикер экрана). */
  tick: (now?: number) => void;
  /** Сдаётся сторона, чей ход. */
  resign: (now?: number) => void;
  /** Ничья по согласию (оба за одной доской). */
  agreeDraw: (now?: number) => void;
  toSetup: () => void;
  /** Восстановить незаконченную партию из localStorage. true — восстановлена. */
  restore: (now?: number) => boolean;
  /** Записать партию (с текущими остатками часов) в localStorage. */
  save: (now?: number) => void;
}

/** localStorage: незаконченная партия «Вдвоём». На сервер не уходит. */
export const LOCAL_GAME_KEY = 'chess.local';

interface Saved {
  v: 1;
  preset: PresetId;
  moves: string[];
  clock: { w: number; b: number; running: boolean } | null;
  /** Нет у сохранений до CHE-44 — тогда новый. */
  id?: string;
  /** Число отмен в партии (CHE-106). */
  takebacks?: number;
  /** Имена и аватарки двух игроков (CHE-130). */
  players?: Record<Color, LocalPlayer>;
}

const initial = {
  phase: 'setup' as LocalPhase,
  gameId: '',
  preset: DEFAULT_PRESET,
  moves: [] as LocalMove[],
  clock: null as Clock | null,
  result: '*' as GameResult,
  endReason: null as EndReason | null,
  flaggedSide: null as Color | null,
  takebacks: 0,
  players: DEFAULT_LOCAL_PLAYERS,
  loaded: false,
};

/** Позиция по списку ходов (правила chess-core). */
export function rulesOf(moves: readonly LocalMove[]): ChessGame {
  const g = createGame();
  for (const m of moves) g.move(m.uci);
  return g;
}

export const turnOf = (moves: readonly unknown[]): Color => (moves.length % 2 === 0 ? 'w' : 'b');

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function clearSaved() {
  storage()?.removeItem(LOCAL_GAME_KEY);
}

export const useLocalStore = create<LocalState>((set, get) => {
  /** Конец партии: часы стоят, сохранённая партия стирается. */
  const finish = (result: GameResult, endReason: EndReason, now: number, extra: Partial<LocalState> = {}) => {
    const { clock, moves } = get();
    set({
      phase: 'over',
      result,
      endReason,
      clock: clock ? stopClock(clock, turnOf(moves), now) : null,
      ...extra,
    });
    clearSaved();
    if (moves.length > 0) {
      const n = Math.ceil(moves.length / 2);
      saveLastGame({
        mode: 'local',
        href: '/local',
        title: 'На одном экране',
        result,
        resultLabel: localResultText(result, endReason, extra.flaggedSide ?? null),
        movesMeta: `${n} ход.`,
      });
    }
  };

  /** Флаг стороны, чей ход: победа соперника или ничья, если соперник не может поставить мат. */
  const checkFlag = (now: number): boolean => {
    const { phase, clock, moves } = get();
    const turn = turnOf(moves);
    if (phase !== 'playing' || !flagged(clock, turn, now)) return false;
    finish(flagResult(rulesOf(moves).fen(), turn), 'timeout', now, { flaggedSide: turn });
    return true;
  };

  return {
    ...initial,

    setPreset: (preset) => {
      if (presetById(preset)) set({ preset });
    },

    setPlayer: (color, patch) => {
      set((s) => ({
        players: {
          ...s.players,
          [color]: {
            name: patch.name !== undefined ? patch.name : s.players[color].name,
            avatar: patch.avatar !== undefined && LOCAL_AVATARS.includes(patch.avatar) ? patch.avatar : s.players[color].avatar,
          },
        },
      }));
    },

    start: (preset = get().preset, now = Date.now()) => {
      const p = presetById(preset) ?? presetById(DEFAULT_PRESET)!;
      set({
        ...initial,
        loaded: true,
        phase: 'playing',
        preset: p.id,
        players: get().players,
        clock: startClock(p.timeControl),
        gameId: newGameId(),
      });
      get().save(now);
    },

    rematch: (now = Date.now()) => get().start(get().preset, now),

    move: (uci, now = Date.now()) => {
      if (get().phase !== 'playing' || checkFlag(now)) return false;
      const { moves, clock, preset } = get();
      const rules = rulesOf(moves);
      const mover = rules.turn();
      const made = rules.move(uci);
      if (!made) return false;
      const tc = presetById(preset)?.timeControl ?? null;
      const next = [...moves, { uci: made.uci, san: made.san }];
      set({ moves: next, clock: clock && tc ? afterMove(clock, tc, mover, made.ply, now) : clock });
      const status = rules.status();
      if (status.over && status.reason) finish(status.result, status.reason, now);
      else get().save(now);
      return true;
    },

    takeback: (now = Date.now()) => {
      if (get().phase !== 'playing' || checkFlag(now)) return false;
      const { moves, takebacks } = get();
      if (moves.length === 0) return false;
      set({ moves: moves.slice(0, moves.length - 1), takebacks: takebacks + 1 });
      get().save(now);
      return true;
    },

    tick: (now = Date.now()) => {
      checkFlag(now);
    },

    resign: (now = Date.now()) => {
      if (get().phase !== 'playing' || checkFlag(now)) return;
      const loser = turnOf(get().moves);
      finish(loser === 'w' ? '0-1' : '1-0', 'resign', now);
    },

    agreeDraw: (now = Date.now()) => {
      if (get().phase !== 'playing' || checkFlag(now)) return;
      finish('1/2-1/2', 'agreement', now);
    },

    toSetup: () => {
      clearSaved();
      set({ ...initial, loaded: true, preset: get().preset, players: get().players });
    },

    restore: (now = Date.now()) => {
      set({ loaded: true });
      const raw = storage()?.getItem(LOCAL_GAME_KEY);
      if (!raw) return false;
      try {
        const saved = JSON.parse(raw) as Saved;
        const preset = presetById(saved.preset);
        if (saved.v !== 1 || !preset || !Array.isArray(saved.moves)) throw new Error('bad save');
        const rules = createGame();
        const moves: LocalMove[] = [];
        for (const uci of saved.moves) {
          const m = rules.move(uci);
          if (!m) throw new Error('bad move');
          moves.push({ uci: m.uci, san: m.san });
        }
        if (rules.status().over) throw new Error('finished');
        if (!!preset.timeControl !== !!saved.clock) throw new Error('bad clock');
        // Время, пока вкладка была закрыта, не списывается: часы идут заново с «сейчас».
        const clock: Clock | null = saved.clock
          ? { w: saved.clock.w, b: saved.clock.b, runningSince: saved.clock.running ? now : null }
          : null;
        const gameId = typeof saved.id === 'string' && saved.id ? saved.id : newGameId();
        const takebacks = typeof saved.takebacks === 'number' && saved.takebacks >= 0 ? Math.floor(saved.takebacks) : 0;
        const sanitize = (c: Color): LocalPlayer => {
          const p = saved.players?.[c];
          const name = typeof p?.name === 'string' && p.name.trim() ? p.name : DEFAULT_LOCAL_PLAYERS[c].name;
          const avatar = p?.avatar && LOCAL_AVATARS.includes(p.avatar) ? p.avatar : DEFAULT_LOCAL_PLAYERS[c].avatar;
          return { name, avatar };
        };
        const players = { w: sanitize('w'), b: sanitize('b') };
        set({ ...initial, loaded: true, phase: 'playing', preset: preset.id, players, moves, clock, gameId, takebacks });
        checkFlag(now);
        return true;
      } catch {
        clearSaved();
        return false;
      }
    },

    save: (now = Date.now()) => {
      const { phase, preset, players, moves, clock, gameId, takebacks } = get();
      if (phase !== 'playing') return;
      const left = clock ? stopClock(clock, turnOf(moves), now) : null;
      const customPlayers =
        players.w.name !== DEFAULT_LOCAL_PLAYERS.w.name ||
        players.w.avatar !== DEFAULT_LOCAL_PLAYERS.w.avatar ||
        players.b.name !== DEFAULT_LOCAL_PLAYERS.b.name ||
        players.b.avatar !== DEFAULT_LOCAL_PLAYERS.b.avatar;
      const saved: Saved = {
        v: 1,
        preset,
        ...(customPlayers ? { players } : {}),
        moves: moves.map((m) => m.uci),
        // Остатки на «сейчас»; при восстановлении часы пойдут заново с момента открытия.
        clock: clock && left ? { w: left.w, b: left.b, running: clock.runningSince !== null } : null,
        id: gameId,
        ...(takebacks > 0 ? { takebacks } : {}),
      };
      try {
        storage()?.setItem(LOCAL_GAME_KEY, JSON.stringify(saved));
      } catch {
        // квота или приватный режим: партия просто не переживёт перезагрузку
      }
    },
  };
});
