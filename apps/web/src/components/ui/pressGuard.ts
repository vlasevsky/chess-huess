import { useRef, type MouseEvent, type PointerEvent } from 'react';

/** Второе нажатие раньше этого срока — двойной щелчок, а не новое решение. */
export const DOUBLE_PRESS_MS = 500;
/** Насколько сдвигается палец между касаниями двойного нажатия. */
const NEAR_PX = 40;

/**
 * Отличает повтор нажатия от нового: та же кнопка или то же место экрана сразу после прошлого нажатия.
 * Место важно, когда окно меняется под пальцем: второе касание попадает уже на другую кнопку.
 * `detail` не хватает: на телефонах он бывает равен 1 у каждого касания. Удержанный Enter — тоже повтор.
 */
export function usePressGuard(): (e: MouseEvent | PointerEvent) => boolean {
  const last = useRef<{ at: number; x: number; y: number; target: EventTarget } | null>(null);
  return (e) => {
    const prev = last.current;
    const now = Date.now();
    last.current = { at: now, x: e.clientX, y: e.clientY, target: e.currentTarget };
    if (e.detail > 1) return true;
    if (!prev || now - prev.at >= DOUBLE_PRESS_MS) return false;
    // У нажатия с клавиатуры координат нет.
    const pointer = e.clientX !== 0 || e.clientY !== 0;
    return prev.target === e.currentTarget || (pointer && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < NEAR_PX);
  };
}
