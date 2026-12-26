import { createGame, type ChessGame } from '@chess/chess-core';
import { beforeEach, describe, expect, it } from 'vitest';
import { applyClick } from '@/features/game/moveHint';
import { clickSquare } from '@/features/online/moveInput';
import { markDropped, wasDropped } from './drop';
import { cancelDrag, movePointer, pressSquare, releasePointer, useDragStore } from './dragStore';
import { squareToView } from './coords';
import { useBoardStore } from './boardStore';

/** Тот же путь, что у экрана игры: клик-клик через clickSquare, ход — в список. */
function wire(color: 'w' | 'b', game: ChessGame = createGame()) {
  const sent: string[] = [];
  const promos: string[] = [];
  useBoardStore.getState().setOnSquare((square, drop) => {
    const scene = useBoardStore.getState();
    const r = clickSquare(game, color, scene.input, square, drop);
    applyClick(r);
    if (r.kind === 'move') sent.push(r.uci);
    if (r.kind === 'promote') promos.push(r.from + r.to);
  });
  return { sent, promos };
}

const ptr = (x = 0, y = 0) => ({ pointerId: 1, x, y });
const at = (sq: string) => {
  const { col, row } = squareToView(sq, 'w');
  return { x: col + 0.5, y: row + 0.5 };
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
  useBoardStore.getState().reset();
  useBoardStore.getState().setOnSquare(null);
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
    expect(useDragStore.getState().point).toEqual(at('f3'));
  });

  it('нелегальный дроп возвращает фигуру: хода нет, выбор остаётся', () => {
    const { sent } = wire('w');
    drag('e2', 'e5');
    expect(sent).toEqual([]);
    expect(useBoardStore.getState().input.selected).toBe('e2');
    expect(useDragStore.getState().dragging).toBeNull();
    expect(useBoardStore.getState().hint?.text).toBe('Этой фигурой сюда нельзя');
    useBoardStore.getState().setHint(null);
    drag('e2', 'd2'); // на свою фигуру: выбор не перескакивает
    expect(useBoardStore.getState().input.selected).toBe('e2');
    expect(useBoardStore.getState().hint?.text).toBe('Этой фигурой сюда нельзя');
    useBoardStore.getState().setHint(null);
    drag('e2', null); // мимо доски
    expect(useBoardStore.getState().hint).toBeNull();
    expect(sent).toEqual([]);
  });

  it('клик-клик продолжает работать: нажатие по цели после выбора', () => {
    const { sent } = wire('w');
    pressSquare('e2', ptr());
    releasePointer(ptr(), 'e2');
    expect(useBoardStore.getState().input.selected).toBe('e2');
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
    expect(useBoardStore.getState().input.selected).toBeNull();
  });

  it('чужой ход во время перетаскивания: выбор сброшен — дроп не делает хода', () => {
    const { sent } = wire('w');
    pressSquare('e2', ptr());
    movePointer(ptr(20, 20), at('e3'), 'e3');
    useBoardStore.getState().setInput({ selected: null, targets: [] });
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
    expect(useBoardStore.getState().input.selected).toBe('e2');
  });

  it('палец отличается от мыши: доска рисует фигуру над ним (CHE-245)', () => {
    wire('w');
    pressSquare('e2', { ...ptr(), touch: true });
    movePointer(ptr(30, -40), at('e4'), 'e4');
    expect(useDragStore.getState()).toMatchObject({ dragging: 'e2', hover: 'e4', touch: true });
    releasePointer(ptr(), 'e4');
    expect(useDragStore.getState().touch).toBe(false);
    pressSquare('d2', ptr());
    expect(useDragStore.getState().touch).toBe(false);
  });

  it('без обработчика (демо) нажатия ничего не делают', () => {
    expect(pressSquare('e2', ptr())).toBe(false);
  });
});

describe('посадка после дропа', () => {
  it('ход, брошенный мышью, доска сажает с места, обычный — перелётом', () => {
    const s = useBoardStore.getState;
    s().loadMoves([
      ['e2e4', 'e4'],
      ['d7d5', 'd5'],
    ]);
    markDropped('e4', 'd5');
    s().playMove(['e4d5', 'exd5']);
    expect(s().captured?.kind).toBe('p');
    expect(s().dropped).toBe(true);
    s().playMove(['d8d5', 'Qxd5']);
    expect(s().dropped).toBe(false);
  });
});
