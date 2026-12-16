import type { ThreeEvent } from '@react-three/fiber';
import { pressSquare } from '../game/dragStore';

export function setCursor(cursor: string) {
  if (typeof document !== 'undefined') document.body.style.cursor = cursor;
}

/**
 * Нажатие на клетку из события сцены (по фигуре или по доске): клик-клик и начало перетаскивания.
 * Дальше указатель ведёт `DragController` в BoardInput.
 */
export function pressFromEvent(square: string, e: ThreeEvent<PointerEvent>) {
  if (e.button !== 0) return;
  if (pressSquare(square, { pointerId: e.pointerId, x: e.clientX, y: e.clientY })) setCursor('grab');
}
