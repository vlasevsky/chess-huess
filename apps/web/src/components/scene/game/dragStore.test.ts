import { createGame, type ChessGame } from '@chess/chess-core';
import { beforeEach, describe, expect, it } from 'vitest';
import { clickSquare } from '@/features/online/moveInput';
import { markDropped, wasDropped } from './drop';
import { DROP_IMPACT_DELAY, impactDelay } from './motion';
import { cancelDrag, dragPoint, movePointer, pressSquare, releasePointer, resolvePressSquare, useDragStore } from './dragStore';
import { squareToWorld } from './coords';
import { useSceneStore } from './sceneStore';

/** Тот же путь, что у экрана игры: клик-клик через clickSquare, ход — в список. */
function wire(color: 'w' | 'b', game: ChessGame = createGame()) {
  const sent: string[] = [];
  const promos: string[] = [];
  useSceneStore.getState().setOnSquare((square) => {
    const scene = useSceneStore.getState();
    const r = clickSquare(game, color, scene.input, square);
    scene.setInput(r.input);
    if (r.kind === 'move') sent.push(r.uci);
    if (r.kind === 'promote') promos.push(r.from + r.to);
  });
  return { sent, promos };
}

const ptr = (x = 0, y = 0) => ({ pointerId: 1, x, y });
const at = (sq: string) => {
  const [x, z] = squareToWorld(sq);
  return { x, z };
};

/** Протащить фигуру from → to (до клетки `to` курсором) и отпустить. */
function drag(from: string, to: string | null) {
  const started = pressSquare(from, ptr());
  movePointer(ptr(30, -40), to ? at(to) : null, to);
  releasePointer(ptr(), to);
  return started;
}

beforeEach(() => {
  cancelDrag();
  useSceneStore.getState().reset();
  useSceneStore.getState().setOnSquare(null);
});

describe('drag-and-drop фигуры', () => {
  it('дроп на легальную клетку — ход тем же путём, что клик-клик', () => {
    const { sent } = wire('w');
    expect(drag('e2', 'e4')).toBe(true);
    expect(sent).toEqual(['e2e4']);
    expect(wasDropped('e2', 'e4')).toBe(true);
    expect(useDragStore.getState()).toMatchObject({ dragging: null, pressed: false });
  });

  it('за чёрных тоже', () => {
    const game = createGame();
    game.move('e2e4');
    const { sent } = wire('b', game);
    expect(drag('g8', 'f6')).toBe(true);
    expect(sent).toEqual(['g8f6']);
  });

  it('во время перетаскивания фигура следует за курсором, подсвечивается клетка под ней', () => {
    wire('w');
    pressSquare('g1', ptr());
    expect(useDragStore.getState().pressed).toBe(true);
    // Порог: дрожание руки — ещё клик, не перетаскивание.
    movePointer(ptr(2, 1), at('g1'), 'g1');
    expect(useDragStore.getState().dragging).toBeNull();
    movePointer(ptr(20, -20), at('f3'), 'f3');
    expect(useDragStore.getState()).toMatchObject({ dragging: 'g1', hover: 'f3' });
    expect(dragPoint).toEqual(at('f3'));
  });

  it('нелегальный дроп возвращает фигуру: хода нет, выбор остаётся', () => {
    const { sent } = wire('w');
    drag('e2', 'e5');
    expect(sent).toEqual([]);
    expect(useSceneStore.getState().input.selected).toBe('e2');
    expect(useDragStore.getState().dragging).toBeNull();
    drag('e2', null); // мимо доски
    expect(sent).toEqual([]);
  });

  it('клик-клик продолжает работать: нажатие по цели после выбора', () => {
    const { sent } = wire('w');
    pressSquare('e2', ptr());
    releasePointer(ptr(), 'e2');
    expect(useSceneStore.getState().input.selected).toBe('e2');
    expect(pressSquare('e4', ptr())).toBe(false);
    releasePointer(ptr(), 'e4');
    expect(sent).toEqual(['e2e4']);
  });

  it('повторный клик по выбранной фигуре снимает выбор, а перетаскивание — нет', () => {
    wire('w');
    pressSquare('e2', ptr());
    releasePointer(ptr(), 'e2');
    pressSquare('e2', ptr());
    releasePointer(ptr(), 'e2');
    expect(useSceneStore.getState().input.selected).toBeNull();
  });

  it('чужой ход во время перетаскивания: выбор сброшен — дроп не делает хода', () => {
    const { sent } = wire('w');
    pressSquare('e2', ptr());
    movePointer(ptr(20, 20), at('e3'), 'e3');
    useSceneStore.getState().setInput({ selected: null, targets: [] });
    releasePointer(ptr(), 'e4');
    expect(sent).toEqual([]);
  });

  it('дроп пешки на последнюю горизонталь открывает выбор превращения, как клик-клик', () => {
    const { promos, sent } = wire('w', createGame('8/4P3/8/8/8/8/k7/4K3 w - - 0 1'));
    drag('e7', 'e8');
    expect(promos).toEqual(['e7e8']);
    expect(sent).toEqual([]);
  });

  it('второй палец во время перетаскивания игнорируется', () => {
    wire('w');
    pressSquare('e2', ptr());
    expect(pressSquare('d2', { pointerId: 2, x: 0, y: 0 })).toBe(false);
    expect(useSceneStore.getState().input.selected).toBe('e2');
  });

  it('без обработчика (демо) нажатия ничего не делают', () => {
    expect(pressSquare('e2', ptr())).toBe(false);
  });
});

describe('посадка после дропа', () => {
  it('взятие брошенной фигурой бьёт жертву сразу, обычный ход — после перелёта', () => {
    const s = useSceneStore.getState;
    s().loadMoves([
      ['e2e4', 'e4'],
      ['d7d5', 'd5'],
    ]);
    markDropped('e4', 'd5');
    s().playMove(['e4d5', 'exd5']);
    expect(s().captured?.kind).toBe('p');
    expect(s().captureDelay).toBe(DROP_IMPACT_DELAY);
    s().playMove(['d8d5', 'Qxd5']);
    expect(s().captureDelay).toBe(impactDelay('d8', 'd5'));
  });
});

describe('хитбокс по основанию', () => {
  const occupied = new Set(['e1', 'e2']);
  it('занятая клетка под курсором важнее верхушки ближней фигуры', () => {
    expect(resolvePressSquare('e1', 'e2', (s) => occupied.has(s))).toBe('e2');
  });
  it('пустая клетка за моделью — берём саму фигуру', () => {
    expect(resolvePressSquare('e1', 'e3', (s) => occupied.has(s))).toBe('e1');
    expect(resolvePressSquare('e1', null, (s) => occupied.has(s))).toBe('e1');
  });
});
