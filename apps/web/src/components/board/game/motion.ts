/** Тайминги анимации фигур на 2D-доске. Чистые функции — покрыты тестами. */

/** Расстояние между клетками в клетках (по прямой). */
export function squareDistance(from: string, to: string): number {
  const dx = from.charCodeAt(0) - to.charCodeAt(0);
  const dy = Number(from[1]) - Number(to[1]);
  return Math.hypot(dx, dy);
}

/** Самый короткий и самый длинный перелёт фигуры, мс (agents/frontend.md: 0.2–0.45 с; блиц — ближе к нижней границе). */
export const MOVE_MIN_MS = 160;
export const MOVE_MAX_MS = 240;

/** Длительность перелёта: длинные ходы чуть дольше, но не затянуто. */
export function moveDurationMs(from: string, to: string): number {
  return Math.round(Math.min(MOVE_MAX_MS, MOVE_MIN_MS + 9 * squareDistance(from, to)));
}

/** Посадка брошенной мышью фигуры на клетку: от точки отпускания до центра клетки. */
export const DROP_SETTLE_MS = 110;

/** Взятая фигура полностью исчезает не позже момента приземления бьющей (CHE-83). */
export const CAPTURE_FADE_MS = 80;

export function captureDelayMs(from: string, to: string, dropped: boolean): number {
  return dropped ? 0 : Math.max(0, moveDurationMs(from, to) - CAPTURE_FADE_MS);
}

/** Когда фигура последнего хода встаёт на клетку: брошенная мышью — после посадки, иначе после перелёта. */
export function arrivalMs(from: string, to: string, dropped: boolean): number {
  return dropped ? DROP_SETTLE_MS : moveDurationMs(from, to);
}

/*
 * VFX хода (CHE-39, Art §6, 3D* §4). Каждый эффект 0.2–0.45 с, стартует в момент прихода фигуры
 * и обрывается следующим ходом или сменой позиции. Ввод эффекты не блокируют.
 */
/** Подъём в полёте + сквош при постановке: столько длится всё после прихода. */
export const LAND_MS = 220;
/** Облачко пыли под фигурой при постановке. */
export const DUST_MS = 300;
/** Взятие: искры и хлопок над клеткой. */
export const SPARK_MS = 340;
/** Взятие: дрожь клетки. */
export const QUAKE_MS = 240;
/** Шах: красный импульс-руна под королём (свечение остаётся, пока шах). */
export const CHECK_PULSE_MS = 420;
/** Мат: вспышка на короле, затем король гаснет и кренится. */
export const MATE_FLASH_MS = 450;
export const MATE_FADE_MS = 400;

/** Системная настройка ОС prefers-reduced-motion: reduce. */
export function prefersSystemReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Итоговый режим уменьшенного движения: системная настройка ИЛИ переключатель в настройках игры (CHE-286). */
export function isReducedMotion(settingReduceMotion = false): boolean {
  return settingReduceMotion || prefersSystemReducedMotion();
}
