/** Тайминги и кривые анимации фигур. Чистые функции — покрыты тестами. */
import type { PieceKind } from './boardState';
import { squareToWorld } from './coords';

/** Пауза перед стартом: фигура сначала поворачивается к цели. */
export const TURN_DELAY = 0.14;

export function squareDistance(from: string, to: string): number {
  const [x1, z1] = squareToWorld(from);
  const [x2, z2] = squareToWorld(to);
  return Math.hypot(x2 - x1, z2 - z1);
}

/** Длительность перемещения в секундах: длинные ходы чуть дольше, но не затянуто. */
export function moveDuration(from: string, to: string): number {
  return Math.min(1.15, 0.42 + 0.11 * squareDistance(from, to));
}

/** Высота дуги: конь перепрыгивает, остальные «шагают» с лёгким подъёмом. */
export function arcHeight(kind: PieceKind, distance: number): number {
  if (kind === 'n') return 0.75;
  return 0.1 + 0.025 * distance;
}

/** Через сколько секунд после начала хода атакующий долетает до жертвы. */
export function impactDelay(from: string, to: string): number {
  return TURN_DELAY + moveDuration(from, to) * 0.74;
}

/** Посадка брошенной фигуры на клетку: короткая, без дуги и разворота. */
export const DROP_SETTLE = 0.16;
/** Удар по жертве после дропа — к концу посадки. */
export const DROP_IMPACT_DELAY = DROP_SETTLE * 0.6;

export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

export function easeOutBack(t: number, overshoot = 1.6): number {
  const c3 = overshoot + 1;
  return 1 + c3 * (t - 1) ** 3 + overshoot * (t - 1) ** 2;
}

export function clamp01(t: number): number {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

/** Кратчайшая разница углов в диапазоне (−π, π]. */
export function angleDelta(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d <= -Math.PI) d += Math.PI * 2;
  return d;
}
