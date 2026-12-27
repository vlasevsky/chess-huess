import { createGame, type ChessGame } from '@chess/chess-core';
import { AI_LEVELS, type AiLevel, type Color, type EndReason, type GameResult } from '@chess/contract';
import { create } from 'zustand';
import { AI_LEVEL_MONSTER, BRILLIANT_MONSTER, useAlbumStore } from '@/features/album/albumStore';
import { useQuestsStore } from '@/features/dailyQuests/questsStore';
import { isServerProgressActive, reportBrilliantMove } from '@/features/progress/progressSync';
import { newGameId } from '@/features/game/gameId';
import { isMoveTimes, moveTimeMs } from '@/features/history/moveTimes';
import {
  afterMove,
  flagged,
  flagResult,
  presetById,
  startClock,
  stopClock,
  type Clock,
  type PresetId,
} from '@/features/game/clock';

/** setup — выбор уровня и цвета; playing — партия; over — итог поверх доски. */
export type AiPhase = 'setup' | 'playing' | 'over';
export type ColorChoice = Color | 'random';

export interface AiMove {
  uci: string;
  san: string;
}

export interface AiState {
  phase: AiPhase;
  /** Id партии на этом устройстве: ключ счётчика «Проверки хода» (CHE-44). Новый на каждую партию. */
  gameId: string;
  level: AiLevel;
  colorChoice: ColorChoice;
  /** Контроль времени (CHE-110); по умолчанию 'none' (без лимита). */
  preset: PresetId;
  clock: Clock | null;
  /** Цвет игрока в текущей партии (для 'random' выбирается при старте). */
  me: Color;
  moves: AiMove[];
  /** Сколько сторона думала над каждым ходом из `moves`, мс; null — партия начата до CHE-225, время неизвестно. */
  moveTimesMs: number[] | null;
  /** Когда начался текущий ход. После перезагрузки сдвинут так, что закрытая вкладка не считается. */
  turnSince: number;
  result: GameResult;
  endReason: EndReason | null;
  /** Номер монстра, которого эта победа впервые открыла в альбоме (CHE-171). */
  newMonster: number | null;
  /** Огонёк: разбор этой победы нашёл «Блестящий» ход игрока, и монстр открылся впервые (CHE-204). */
  brilliantMonster: number | null;
  /** ИИ считает ход. */
  thinking: boolean;
  /** Движок не ответил (не загрузился, упал) — показываем «Повторить». */
  engineError: boolean;
  /** Номер попытки хода ИИ: «Повторить» его увеличивает, и ход запрашивается заново. */
  attempt: number;
  /** Сколько раз отменяли ход в этой партии (CHE-106). */
  takebacks: number;
  /** На каком полуходе ИИ отклонил ничью (CHE-112): кнопка заблокирована до следующего своего хода. */
  drawDeclinedAtPly: number | null;
  /** localStorage уже прочитан (до этого экран настройки не показываем, чтобы не мигал). */
  loaded: boolean;

  setLevel: (level: AiLevel) => void;
  setColorChoice: (choice: ColorChoice) => void;
  setPreset: (preset: PresetId) => void;
  start: (random?: () => number, now?: number) => void;
  /** Реванш: тот же уровень, цвет противоположный фактическому в прошлой партии (контракт §3). */
  rematch: (now?: number) => void;
  /** Ход стороны, чья очередь (игрока или ИИ). false — нелегальный ход или партия не идёт. */
  move: (uci: string, now?: number) => boolean;
  /** Проверка флага часов (CHE-110). */
  tick: (now?: number) => void;
  /** Сохранить партию (с остатками часов) в localStorage. */
  save: (now?: number) => void;
  /** Игрок уходит со страницы: дописать время текущего хода, если в хранилище всё ещё эта позиция. */
  saveOnLeave: (now?: number) => void;
  /** Отмена хода (CHE-106): 1 полуход, если думает ИИ, или 2 полухода, если очередь игрока. */
  takeback: (now?: number) => boolean;
  /** Разбор закончен и нашёл «Блестящий» ход игрока: за победу открывает Огонька. */
  brilliantFound: () => void;
  /** Ничья по согласию с ИИ (CHE-112). */
  agreeDraw: () => void;
  /** Зафиксировать отказ ИИ от ничьей на текущем полуходе (CHE-112). */
  markDrawDeclined: (ply: number) => void;
  /** Игрок сдаётся (в любой момент партии, в том числе пока ИИ думает). */
  resign: () => void;
  setThinking: (thinking: boolean) => void;
  setEngineError: (failed: boolean) => void;
  retryEngine: () => void;
  toSetup: () => void;
  /** Восстановить незаконченную партию из localStorage. true — восстановлена. */
  restore: () => boolean;
}

/** localStorage: незаконченная партия против ИИ. На сервер не уходит. */
export const AI_GAME_KEY = 'chess.ai';
export const DEFAULT_LEVEL: AiLevel = 1;

interface Saved {
  v: 1;
  level: AiLevel;
  colorChoice: ColorChoice;
  me: Color;
  moves: string[];
  /** Нет у сохранений до CHE-44 — тогда новый. */
  id?: string;
  /** Число отмен в партии (CHE-106). */
  takebacks?: number;
  /** Время ходов и уже потраченное на текущий ход, мс (CHE-225). Нет у прежних сохранений. */
  times?: number[];
  spent?: number;
  /** Контроль времени и остатки часов (CHE-110). */
  preset?: PresetId;
  clock?: { w: number; b: number; running: boolean } | null;
}

const initialGame = {
  phase: 'setup' as AiPhase,
  gameId: '',
  me: 'w' as Color,
  moves: [] as AiMove[],
  moveTimesMs: [] as number[] | null,
  turnSince: 0,
  clock: null as Clock | null,
  result: '*' as GameResult,
  endReason: null as EndReason | null,
  thinking: false,
  newMonster: null,
  brilliantMonster: null,
  engineError: false,
  attempt: 0,
  takebacks: 0,
  drawDeclinedAtPly: null as number | null,
};

/** Позиция по списку ходов (правила chess-core). */
export function rulesOf(moves: readonly AiMove[]): ChessGame {
  const g = createGame();
  for (const m of moves) g.move(m.uci);
  return g;
}

export const turnOf = (moves: readonly unknown[]): Color => (moves.length % 2 === 0 ? 'w' : 'b');

/** Чей сейчас ход ИИ: партия идёт и очередь не игрока. */
export const isAiTurn = (s: Pick<AiState, 'phase' | 'moves' | 'me'>) => s.phase === 'playing' && turnOf(s.moves) !== s.me;

const isLevel = (v: unknown): v is AiLevel => AI_LEVELS.includes(v as AiLevel);
const isColor = (v: unknown): v is Color => v === 'w' || v === 'b';

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function writeSaved(s: AiState, now = Date.now()) {
  const left = s.clock ? stopClock(s.clock, turnOf(s.moves), now) : null;
  const saved: Saved = {
    v: 1,
    level: s.level,
    colorChoice: s.colorChoice,
    me: s.me,
    moves: s.moves.map((m) => m.uci),
    id: s.gameId,
    ...(s.takebacks > 0 ? { takebacks: s.takebacks } : {}),
    ...(s.moveTimesMs ? { times: s.moveTimesMs, spent: moveTimeMs(s.turnSince, now) } : {}),
    ...(s.preset !== 'none'
      ? {
          preset: s.preset,
          clock: s.clock && left ? { w: left.w, b: left.b, running: s.clock.runningSince !== null } : null,
        }
      : {}),
  };
  try {
    storage()?.setItem(AI_GAME_KEY, JSON.stringify(saved));
  } catch {
    // квота или приватный режим: партия просто не переживёт перезагрузку
  }
}

function clearSaved() {
  storage()?.removeItem(AI_GAME_KEY);
}

export const useAiStore = create<AiState>((set, get) => {
  const finish = (result: GameResult, endReason: EndReason, now = Date.now()) => {
    const { level, me, clock, moves } = get();
    const won = result === (me === 'w' ? '1-0' : '0-1');
    const monster = AI_LEVEL_MONSTER[level];
    set({
      newMonster: won && useAlbumStore.getState().unlock(monster) ? monster : null,
      phase: 'over',
      result,
      endReason,
      thinking: false,
      engineError: false,
      clock: clock ? stopClock(clock, turnOf(moves), now) : null,
    });
    clearSaved();
    if (won && moves.length >= 2) useQuestsStore.getState().recordGame({ won, friend: false });
  };

  const checkFlag = (now: number): boolean => {
    const { phase, clock, moves } = get();
    const turn = turnOf(moves);
    if (phase !== 'playing' || !flagged(clock, turn, now)) return false;
    finish(flagResult(rulesOf(moves).fen(), turn), 'timeout', now);
    return true;
  };

  return {
    ...initialGame,
    level: DEFAULT_LEVEL,
    colorChoice: 'w',
    preset: 'none',
    loaded: false,

    brilliantFound: () => {
      const { phase, result, me, gameId } = get();
      if (phase !== 'over' || result !== (me === 'w' ? '1-0' : '0-1')) return;
      if (useAlbumStore.getState().unlock(BRILLIANT_MONSTER)) set({ brilliantMonster: BRILLIANT_MONSTER });
      if (gameId && isServerProgressActive()) void reportBrilliantMove(gameId);
    },

    setLevel: (level) => {
      if (isLevel(level)) set({ level });
    },

    setColorChoice: (colorChoice) => set({ colorChoice }),

    setPreset: (preset) => {
      if (presetById(preset)) set({ preset });
    },

    start: (random = Math.random, now = Date.now()) => {
      const { colorChoice, preset } = get();
      const me: Color = colorChoice === 'random' ? (random() < 0.5 ? 'w' : 'b') : colorChoice;
      const p = presetById(preset) ?? presetById('none')!;
      set({ ...initialGame, loaded: true, phase: 'playing', me, clock: startClock(p.timeControl), gameId: newGameId(), turnSince: now });
      writeSaved(get(), now);
    },

    rematch: (now = Date.now()) => {
      const { me: prevMe, preset } = get();
      const me: Color = prevMe === 'w' ? 'b' : 'w';
      const p = presetById(preset) ?? presetById('none')!;
      set({ ...initialGame, loaded: true, phase: 'playing', me, clock: startClock(p.timeControl), gameId: newGameId(), turnSince: now });
      writeSaved(get(), now);
    },

    move: (uci, now = Date.now()) => {
      if (get().phase !== 'playing' || checkFlag(now)) return false;
      const { moves, clock, preset, moveTimesMs, turnSince } = get();
      const rules = rulesOf(moves);
      const mover = rules.turn();
      const made = rules.move(uci);
      if (!made) return false;
      const tc = presetById(preset)?.timeControl ?? null;
      set({
        moves: [...moves, { uci: made.uci, san: made.san }],
        moveTimesMs: moveTimesMs && [...moveTimesMs, moveTimeMs(turnSince, now)],
        turnSince: now,
        clock: clock && tc ? afterMove(clock, tc, mover, made.ply, now) : clock,
        engineError: false,
      });
      const status = rules.status();
      if (status.over && status.reason) finish(status.result, status.reason, now);
      else writeSaved(get(), now);
      return true;
    },

    tick: (now = Date.now()) => {
      checkFlag(now);
    },

    save: (now = Date.now()) => {
      if (get().phase === 'playing') writeSaved(get(), now);
    },

    saveOnLeave: (now = Date.now()) => {
      const s = get();
      if (s.phase !== 'playing') return;
      try {
        // Партию могли продолжить или закончить в другой вкладке: старую позицию поверх не пишем.
        const saved = JSON.parse(storage()?.getItem(AI_GAME_KEY) ?? 'null') as Saved | null;
        if (saved?.id === s.gameId && saved.moves.join() === s.moves.map((m) => m.uci).join()) writeSaved(s, now);
      } catch {
        // битое сохранение разберёт restore
      }
    },

    takeback: (now = Date.now()) => {
      const { phase, moves, me, takebacks, moveTimesMs } = get();
      if (phase !== 'playing') return false;
      const plies = turnOf(moves) === me ? 2 : 1;
      const minMoves = me === 'w' ? 1 : 2;
      if (moves.length < minMoves || moves.length < plies) return false;
      set({
        moves: moves.slice(0, moves.length - plies),
        moveTimesMs: moveTimesMs && moveTimesMs.slice(0, moves.length - plies),
        turnSince: now,
        thinking: false,
        engineError: false,
        takebacks: takebacks + 1,
      });
      writeSaved(get(), now);
      return true;
    },

    agreeDraw: () => {
      if (get().phase !== 'playing') return;
      finish('1/2-1/2', 'agreement');
    },

    markDrawDeclined: (ply) => set({ drawDeclinedAtPly: ply }),

    resign: () => {
      if (get().phase !== 'playing') return;
      finish(get().me === 'w' ? '0-1' : '1-0', 'resign');
    },

    setThinking: (thinking) => set({ thinking }),
    setEngineError: (engineError) => set({ engineError }),
    retryEngine: () => set((s) => ({ engineError: false, attempt: s.attempt + 1 })),

    toSetup: () => {
      clearSaved();
      set({ ...initialGame, loaded: true });
    },

    restore: () => {
      set({ loaded: true });
      const raw = storage()?.getItem(AI_GAME_KEY);
      if (!raw) return false;
      try {
        const saved = JSON.parse(raw) as Saved;
        if (saved.v !== 1 || !isLevel(saved.level) || !isColor(saved.me) || !Array.isArray(saved.moves)) {
          throw new Error('bad save');
        }
        const colorChoice: ColorChoice = saved.colorChoice === 'random' || isColor(saved.colorChoice) ? saved.colorChoice : saved.me;
        const rules = createGame();
        const moves: AiMove[] = [];
        for (const uci of saved.moves) {
          const m = rules.move(String(uci));
          if (!m) throw new Error('bad move');
          moves.push({ uci: m.uci, san: m.san });
        }
        if (rules.status().over) throw new Error('finished');
        const gameId = typeof saved.id === 'string' && saved.id ? saved.id : newGameId();
        const takebacks = typeof saved.takebacks === 'number' && saved.takebacks >= 0 ? Math.floor(saved.takebacks) : 0;
        const presetInfo = saved.preset ? presetById(saved.preset) : presetById('none');
        const preset: PresetId = presetInfo?.id ?? 'none';
        const clock: Clock | null =
          presetInfo?.timeControl && saved.clock
            ? { w: saved.clock.w, b: saved.clock.b, runningSince: saved.clock.running ? Date.now() : null }
            : null;
        const moveTimesMs = isMoveTimes(saved.times, moves.length) ? saved.times : moves.length === 0 ? [] : null;
        const spent = typeof saved.spent === 'number' && saved.spent > 0 ? saved.spent : 0;
        const turnSince = Date.now() - spent;
        set({ ...initialGame, loaded: true, phase: 'playing', level: saved.level, colorChoice, preset, clock, me: saved.me, moves, moveTimesMs, turnSince, gameId, takebacks });
        return true;
      } catch {
        clearSaved();
        return false;
      }
    },
  };
});
