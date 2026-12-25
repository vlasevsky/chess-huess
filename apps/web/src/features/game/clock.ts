import {
  TIME_CONTROL_PRESETS,
  timeControlLabel,
  type Color,
  type FEN,
  type GameResult,
  type TimeControl,
} from '@chess/contract';

/** Пресет контроля времени: подпись (`'3+2'`) или «Без лимита». */
export type PresetId = string;
export const NO_LIMIT: PresetId = 'none';

export interface Preset {
  id: PresetId;
  label: string;
  timeControl: TimeControl | null;
}

/** Чипсы экрана настройки: `1+1`, `3+2`, `5+0`, `10+0`, «Без лимита» (контракт §1). */
export const PRESETS: readonly Preset[] = [
  ...TIME_CONTROL_PRESETS.map((tc) => ({ id: timeControlLabel(tc), label: timeControlLabel(tc), timeControl: tc })),
  { id: NO_LIMIT, label: 'Без лимита', timeControl: null },
];

export const DEFAULT_PRESET: PresetId = '5+0';

export const presetById = (id: PresetId): Preset | undefined => PRESETS.find((p) => p.id === id);

const plural = new Intl.PluralRules('ru');
const units = (n: number, one: string, few: string, many: string) => {
  const form = plural.select(n);
  return `${n}\u00a0${form === 'one' ? one : form === 'few' ? few : many}`;
};

/**
 * Контроль словами: «3 минуты каждому, за ход добавляется 2 секунды» (CHE-281).
 * Без лимита времени нет ни на партию, ни на ход, в том числе на первый (контракт §4, «Без лимита»).
 */
export function timeControlNote(tc: TimeControl | null): string {
  if (!tc) return 'Время не ограничено ни на партию, ни на ход';
  const start = units(tc.initialSec / 60, 'минута', 'минуты', 'минут');
  if (tc.incrementSec === 0) return `${start} каждому, без прибавки за ход`;
  return `${start} каждому, за ход добавляется ${units(tc.incrementSec, 'секунда', 'секунды', 'секунд')}`;
}

/** Меньше этого остатка часы тревожно краснеют и пульсируют (UX/UI §3.3). */
export const LOW_TIME_MS = 30_000;
/** Меньше этого остатка время показывается с десятыми, а часы на своём ходу — сплошь красные. */
export const CRITICAL_TIME_MS = 10_000;

/**
 * Часы партии без сервера. `w`/`b` — остаток в мс на момент `runningSince`.
 * Если `runningSince !== null`, идут часы стороны, чей ход; иначе часы стоят.
 */
export interface Clock {
  w: number;
  b: number;
  runningSince: number | null;
}

export function startClock(tc: TimeControl | null): Clock | null {
  if (!tc) return null;
  return { w: tc.initialSec * 1000, b: tc.initialSec * 1000, runningSince: null };
}

/** Остаток стороны `side` сейчас; `turn` — чей ход (чьи часы идут). */
export function remaining(clock: Clock, side: Color, turn: Color, now: number): number {
  if (clock.runningSince === null || side !== turn) return clock[side];
  return Math.max(0, clock[side] - Math.max(0, now - clock.runningSince));
}

/**
 * Часы после хода стороны `mover` (полуход `ply`, первый ход белых — 1).
 * Как в онлайне (контракт §4, «Часы»): часы стороны не идут до её первого хода —
 * после первого хода белых часы стоят, после первого хода чёрных пошли часы белых.
 * Сходивший получает прибавку `incrementSec`.
 */
export function afterMove(clock: Clock, tc: TimeControl, mover: Color, ply: number, now: number): Clock {
  const left = remaining(clock, mover, mover, now);
  return { ...clock, [mover]: left + tc.incrementSec * 1000, runningSince: ply >= 2 ? now : null };
}

/** Остановить часы, записав текущий остаток (конец партии, сохранение). */
export function stopClock(clock: Clock, turn: Color, now: number): Clock {
  return { ...clock, [turn]: remaining(clock, turn, turn, now), runningSince: null };
}

/** У стороны, чей ход, вышло время. */
export function flagged(clock: Clock | null, turn: Color, now: number): boolean {
  return clock !== null && clock.runningSince !== null && remaining(clock, turn, turn, now) <= 0;
}

/**
 * Может ли сторона `color` поставить мат хоть какой-то последовательностью ходов
 * (контракт §4, «Флаг»): нет, если у неё только король, король и слон или король и конь.
 */
export function canMate(fen: FEN, color: Color): boolean {
  const placement = fen.split(' ')[0] ?? '';
  let minors = 0;
  for (const ch of placement) {
    if (!/[a-z]/i.test(ch)) continue;
    const mine = color === 'w' ? ch === ch.toUpperCase() : ch === ch.toLowerCase();
    if (!mine) continue;
    const piece = ch.toLowerCase();
    if (piece === 'k') continue;
    if (piece === 'b' || piece === 'n') minors++;
    else return true; // пешка, ладья, ферзь
  }
  return minors >= 2;
}

/** Итог при флаге стороны `side` в позиции `fen`: победа соперника или ничья, если ему нечем матовать. */
export function flagResult(fen: FEN, side: Color): GameResult {
  const winner: Color = side === 'w' ? 'b' : 'w';
  if (!canMate(fen, winner)) return '1/2-1/2';
  return winner === 'w' ? '1-0' : '0-1';
}

/** `5:00`, `0:42`; меньше 10 с — с десятыми: `9.4`. */
export function formatClock(ms: number): string {
  const safe = Math.max(0, ms);
  if (safe < CRITICAL_TIME_MS) return (Math.floor(safe / 100) / 10).toFixed(1);
  const total = Math.ceil(safe / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
