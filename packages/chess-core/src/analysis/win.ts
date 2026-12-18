// Перевод оценки движка в шанс на победу (win%). Решения CHE-41, Q3 и Q13.
import type { Color, Eval } from '@chess/contract';

/** Сантипешки обрезаются до ±CP_CAP перед пересчётом в win%. */
export const CP_CAP = 1000;

/** win% стороны, у которой оценка `cp` (сантипешки с её точки зрения): 0..100. */
export function winPercentFromCp(cp: number): number {
  const c = Math.max(-CP_CAP, Math.min(CP_CAP, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
}

/**
 * win% белых по оценке из контракта (`Eval` со стороны белых).
 * Мат в N → 100 или 0 по знаку. Мат на доске (`mate 0`) — проиграл тот, кто должен ходить,
 * поэтому нужен `sideToMove`.
 */
export function whiteWinPercent(ev: Eval, sideToMove: Color): number {
  if (ev.type === 'mate') {
    if (ev.value > 0) return 100;
    if (ev.value < 0) return 0;
    return sideToMove === 'w' ? 0 : 100;
  }
  return winPercentFromCp(ev.value);
}

/** win% стороны `color` в позиции, где ходит `sideToMove`. */
export function winPercentFor(ev: Eval, color: Color, sideToMove: Color): number {
  const w = whiteWinPercent(ev, sideToMove);
  return color === 'w' ? w : 100 - w;
}

export const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');

/** Кто ходит после полухода `ply` (нечётный полуход — ход белых, см. `nextPly`). */
export const sideToMoveAfter = (ply: number): Color => (ply % 2 === 1 ? 'b' : 'w');
/** Кто сделал полуход `ply`. */
export const moverOf = (ply: number): Color => (ply % 2 === 1 ? 'w' : 'b');
