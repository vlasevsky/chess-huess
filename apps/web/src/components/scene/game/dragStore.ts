import { create } from 'zustand';
import { clearDropped, markDropped } from './drop';
import { useSceneStore } from './sceneStore';

/**
 * Drag-and-drop фигуры поверх клик-клик ввода (3D* §2, UX/UI §4).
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
  /** Нажата своя фигура (возможно, начнётся перетаскивание): камера не должна вращаться. */
  pressed: boolean;
}

const IDLE: DragState = { dragging: null, hover: null, pressed: false };

export const useDragStore = create<DragState>(() => IDLE);

/** Точка над доской, к которой тянется фигура (мировые X/Z). Меняется каждый кадр — не в сторе. */
export const dragPoint = { x: 0, z: 0 };

let press: Press | null = null;

/**
 * Клетка, по которой нажали. Хитбокс в первую очередь — основание фигуры и плоскость клетки:
 * если луч сквозь модель попал в занятую клетку, берём её, а не фигуру, чью верхушку задели.
 */
export function resolvePressSquare(pieceSquare: string, boardSquare: string | null, occupied: (sq: string) => boolean) {
  return boardSquare && boardSquare !== pieceSquare && occupied(boardSquare) ? boardSquare : pieceSquare;
}

/** Нажатие на клетку (по фигуре или по доске). Возвращает true, если можно начинать перетаскивание. */
export function pressSquare(square: string, pointer: { pointerId: number; x: number; y: number }): boolean {
  const scene = useSceneStore.getState();
  const onSquare = scene.onSquare;
  if (!onSquare) return false;
  // Второй палец во время перетаскивания игнорируем, чтобы фигура не прыгала.
  if (press) return false;
  clearDropped();
  const wasSelected = scene.input.selected === square;
  // Нажатие по невыбранной клетке — обычный «клик»: выбор фигуры, ход в цель или сброс.
  if (!wasSelected) onSquare(square);
  if (useSceneStore.getState().input.selected !== square) return false;
  press = { pointerId: pointer.pointerId, square, wasSelected, x: pointer.x, y: pointer.y };
  useDragStore.setState({ pressed: true });
  return true;
}

/** Движение указателя. `board` — точка под указателем на высоте поднятой фигуры, `square` — клетка там. */
export function movePointer(pointer: { pointerId: number; x: number; y: number }, board: { x: number; z: number } | null, square: string | null) {
  if (!press || pointer.pointerId !== press.pointerId) return;
  const drag = useDragStore.getState();
  if (!drag.dragging) {
    if (Math.hypot(pointer.x - press.x, pointer.y - press.y) < DRAG_THRESHOLD) return;
    // Позиция могла смениться (ход соперника) — тащим только всё ещё выбранную фигуру.
    if (useSceneStore.getState().input.selected !== press.square) {
      cancelDrag();
      return;
    }
  }
  if (board) {
    dragPoint.x = board.x;
    dragPoint.z = board.z;
  }
  if (!drag.dragging || drag.hover !== square) useDragStore.setState({ dragging: press.square, hover: square });
}

/** Отпускание. `square` — клетка под перетаскиваемой фигурой (или null — мимо доски). */
export function releasePointer(pointer: { pointerId: number }, square: string | null) {
  if (!press || pointer.pointerId !== press.pointerId) return;
  const p = press;
  press = null;
  const wasDragging = useDragStore.getState().dragging !== null;
  const scene = useSceneStore.getState();
  if (wasDragging) {
    // Легальная клетка — тот же путь, что второй клик. Нелегальная — фигура возвращается, выбор остаётся.
    if (square && square !== p.square && scene.input.selected === p.square && scene.input.targets.includes(square)) {
      markDropped(p.square, square);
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
