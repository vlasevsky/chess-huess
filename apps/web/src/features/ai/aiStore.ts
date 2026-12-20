import { createGame, type ChessGame } from '@chess/chess-core';
import { AI_LEVEL_NAMES, AI_LEVELS, type AiLevel, type Color, type EndReason, type GameResult } from '@chess/contract';
import { create } from 'zustand';
import { newGameId } from '@/features/game/gameId';
import { saveLastGame } from '@/features/home/lastGame';
import { aiResultText } from './texts';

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
  /** Цвет игрока в текущей партии (для 'random' выбирается при старте). */
  me: Color;
  moves: AiMove[];
  result: GameResult;
  endReason: EndReason | null;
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
  start: (random?: () => number) => void;
  /** Реванш: тот же уровень, цвет противоположный фактическому в прошлой партии (контракт §3). */
  rematch: () => void;
  /** Ход стороны, чья очередь (игрока или ИИ). false — нелегальный ход или партия не идёт. */
  move: (uci: string) => boolean;
  /** Отмена хода (CHE-106): 1 полуход, если думает ИИ, или 2 полухода, если очередь игрока. */
  takeback: () => boolean;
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
export const DEFAULT_LEVEL: AiLevel = 2;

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
}

const initialGame = {
  phase: 'setup' as AiPhase,
  gameId: '',
  me: 'w' as Color,
  moves: [] as AiMove[],
  result: '*' as GameResult,
  endReason: null as EndReason | null,
  thinking: false,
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

function writeSaved(s: AiState) {
  const saved: Saved = {
    v: 1,
    level: s.level,
    colorChoice: s.colorChoice,
    me: s.me,
    moves: s.moves.map((m) => m.uci),
    id: s.gameId,
    ...(s.takebacks > 0 ? { takebacks: s.takebacks } : {}),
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
  const finish = (result: GameResult, endReason: EndReason) => {
    const { level, me, moves } = get();
    set({ phase: 'over', result, endReason, thinking: false, engineError: false });
    clearSaved();
    if (moves.length > 0) {
      const t = aiResultText(result, endReason, me);
      const n = Math.ceil(moves.length / 2);
      saveLastGame({
        mode: 'ai',
        href: '/ai',
        title: `Против ИИ · ${AI_LEVEL_NAMES[level]}`,
        result,
        resultLabel: [t.title, t.detail].filter(Boolean).join(' · '),
        movesMeta: `${n} ход.`,
      });
    }
  };

  return {
    ...initialGame,
    level: DEFAULT_LEVEL,
    colorChoice: 'w',
    loaded: false,

    setLevel: (level) => {
      if (isLevel(level)) set({ level });
    },

    setColorChoice: (colorChoice) => set({ colorChoice }),

    start: (random = Math.random) => {
      const { colorChoice } = get();
      const me: Color = colorChoice === 'random' ? (random() < 0.5 ? 'w' : 'b') : colorChoice;
      set({ ...initialGame, loaded: true, phase: 'playing', me, gameId: newGameId() });
      writeSaved(get());
    },

    rematch: () => {
      const me: Color = get().me === 'w' ? 'b' : 'w';
      set({ ...initialGame, loaded: true, phase: 'playing', me, gameId: newGameId() });
      writeSaved(get());
    },

    move: (uci) => {
      if (get().phase !== 'playing') return false;
      const { moves } = get();
      const rules = rulesOf(moves);
      const made = rules.move(uci);
      if (!made) return false;
      set({ moves: [...moves, { uci: made.uci, san: made.san }], engineError: false });
      const status = rules.status();
      if (status.over && status.reason) finish(status.result, status.reason);
      else writeSaved(get());
      return true;
    },

    takeback: () => {
      const { phase, moves, me, takebacks } = get();
      if (phase !== 'playing') return false;
      const plies = turnOf(moves) === me ? 2 : 1;
      const minMoves = me === 'w' ? 1 : 2;
      if (moves.length < minMoves || moves.length < plies) return false;
      set({
        moves: moves.slice(0, moves.length - plies),
        thinking: false,
        engineError: false,
        takebacks: takebacks + 1,
      });
      writeSaved(get());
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
        set({ ...initialGame, loaded: true, phase: 'playing', level: saved.level, colorChoice, me: saved.me, moves, gameId, takebacks });
        return true;
      } catch {
        clearSaved();
        return false;
      }
    },
  };
});
