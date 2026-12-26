import { create } from 'zustand';
import { clearDropped, markDropped } from './drop';
import { useBoardStore } from './boardStore';

/**
 * Drag-and-drop фигуры поверх клик-клик ввода (UX/UI §4).
 *
 * Весь ход идёт через тот же `sceneStore.onSquare`, что и клик-клик: нажатие на свою
 * фигуру выбирает её, отпускание над легальной клеткой — это «второй клик» по цели.
 * Поэтому превращение, очередь хода и отправка на сервер работают одинаково для обоих способов.
 */

/** Сдвиг указателя (px), после которого нажатие считается перетаскиванием, а не кликом. */
export const DRAG_THRESHOLD = 4;

interface Press {
  pointerId: number;
  square: string;
  /** Клетка уже была выбрана до нажатия: отпускание без перетаскивания снимет выбор. */
  wasSelected: boolean;
  x: number;
  y: number;
}

interface DragState {
  /** Клетка фигуры, которую тащат; null — не тащат. */
  dragging: string | null;
  /** Клетка под фигурой во время перетаскивания. */
  hover: string | null;
  /** Нажата своя фигура (возможно, начнётся перетаскивание). */
  pressed: boolean;
  /**
   * Точка под указателем в клетках от левого верхнего угла окна доски (0–8, как на экране).
   * Центр перетаскиваемой фигуры. null — не тащат.
   */
  point: BoardPoint | null;
  /** Тащат пальцем: фигура крупнее и поднята над ним, клетка под пальцем подсвечена (CHE-245). */
  touch: boolean;
}

export interface BoardPoint {
  x: number;
  y: number;
}

const IDLE: DragState = { dragging: null, hover: null, pressed: false, point: null, touch: false };

export const useDragStore = create<DragState>(() => IDLE);

let press: Press | null = null;

/** Нажатие на клетку (по фигуре или по доске). Возвращает true, если можно начинать перетаскивание. */
export function pressSquare(square: string, pointer: { pointerId: number; x: number; y: number; touch?: boolean }): boolean {
  const scene = useBoardStore.getState();
  const onSquare = scene.onSquare;
  if (!onSquare) return false;
  // Второй палец во время перетаскивания игнорируем, чтобы фигура не прыгала.
  if (press) return false;
  clearDropped();
  if (scene.held) scene.setHeld(null);
  const wasSelected = scene.input.selected === square;
  // Нажатие по невыбранной клетке — обычный «клик»: выбор фигуры, ход в цель или сброс.
  if (!wasSelected) onSquare(square);
  if (useBoardStore.getState().input.selected !== square) return false;
  press = { pointerId: pointer.pointerId, square, wasSelected, x: pointer.x, y: pointer.y };
  useDragStore.setState({ pressed: true, touch: pointer.touch ?? false });
  return true;
}

/** Движение указателя. `board` — точка под указателем на сетке доски (в клетках), `square` — клетка там. */
export function movePointer(pointer: { pointerId: number; x: number; y: number }, board: BoardPoint | null, square: string | null) {
  if (!press || pointer.pointerId !== press.pointerId) return;
  const drag = useDragStore.getState();
  if (!drag.dragging) {
    if (Math.hypot(pointer.x - press.x, pointer.y - press.y) < DRAG_THRESHOLD) return;
    // Позиция могла смениться (ход соперника) — тащим только всё ещё выбранную фигуру.
    if (useBoardStore.getState().input.selected !== press.square) {
      cancelDrag();
      return;
    }
  }
  useDragStore.setState({ dragging: press.square, hover: square, point: board ?? drag.point });
}

/** Отпускание. `square` — клетка под перетаскиваемой фигурой (или null — мимо доски). */
export function releasePointer(pointer: { pointerId: number }, square: string | null) {
  if (!press || pointer.pointerId !== press.pointerId) return;
  const p = press;
  press = null;
  const wasDragging = useDragStore.getState().dragging !== null;
  const scene = useBoardStore.getState();
  if (wasDragging) {
    // Легальная клетка — тот же путь, что второй клик. Нелегальная — фигура возвращается, выбор остаётся,
    // экран объясняет почему (CHE-282). Мимо доски и на своё место — без объяснений.
    if (!square || square === p.square || scene.input.selected !== p.square) {
      // хода нет
    } else if (!scene.input.targets.includes(square)) {
      scene.onSquare?.(square, true);
    } else {
      markDropped(p.square, square);
      // Фигура остаётся там, где её отпустили, пока ход не сыгран (или открыт выбор превращения).
      const point = useDragStore.getState().point;
      if (point) scene.setHeld({ square: p.square, point });
      scene.onSquare?.(square);
    }
  } else if (p.wasSelected) {
    // Клик (без перетаскивания) по уже выбранной фигуре снимает выбор.
    scene.onSquare?.(p.square);
  }
  useDragStore.setState(IDLE);
}

/** Прервать перетаскивание (pointercancel, смена позиции, размонтирование). Фигура вернётся на место. */
export function cancelDrag() {
  press = null;
  useDragStore.setState(IDLE);
}
