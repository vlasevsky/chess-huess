import { beforeEach, describe, expect, it } from 'vitest';
import { worldToSquare } from '../board/BoardInput';
import { squareToWorld } from './coords';
import { useSceneStore } from './sceneStore';

beforeEach(() => useSceneStore.getState().reset());

describe('sceneStore для игры', () => {
  it('playMove двигает фигуру и помечает последний ход и шах', () => {
    const s = useSceneStore.getState;
    s().setInput({ selected: 'e2', targets: ['e4'] });
    s().playMove(['e2e4', 'e4']);
    expect(s().pieces.find((p) => p.square === 'e4')?.kind).toBe('p');
    expect(s().lastMove).toEqual(['e2', 'e4']);
    expect(s().input.selected).toBeNull();
    s().playMove(['f7f6', 'f6']);
    s().playMove(['d1h5', 'Qh5+']);
    expect(s().checked).toBe('b');
  });

  it('loadMoves ставит позицию без анимации и с новым поколением', () => {
    const before = useSceneStore.getState().generation;
    useSceneStore.getState().loadMoves([
      ['f2f3', 'f3'],
      ['e7e5', 'e5'],
      ['g2g4', 'g4'],
      ['d8h4', 'Qh4#'],
    ]);
    const s = useSceneStore.getState();
    expect(s.generation).toBe(before + 1);
    expect(s.ply).toBe(4);
    expect(s.pieces.find((p) => p.square === 'h4')?.kind).toBe('q');
    expect(s.mated).toBe(true);
    expect(s.checked).toBe('w');
    expect(s.captured).toBeNull();
  });

  it('worldToSquare обратна squareToWorld', () => {
    for (const sq of ['a1', 'h8', 'e4', 'd5']) {
      const [x, z] = squareToWorld(sq);
      expect(worldToSquare(x + 0.3, z - 0.3)).toBe(sq);
    }
    expect(worldToSquare(4.2, 0)).toBeNull();
  });
});

describe('превращение после дропа', () => {
  it('выбор фигуры сохраняет отметку дропа (посадка с места), отмена — снимает', async () => {
    const { markDropped, isDropPending, wasDropped } = await import('./drop');
    const s = useSceneStore.getState;
    markDropped('e7', 'e8');
    const picked = s().askPromotion({ from: 'e7', to: 'e8', color: 'w' });
    expect(isDropPending('e7', 'e8')).toBe(true);
    s().answerPromotion('q');
    await expect(picked).resolves.toBe('q');
    expect(wasDropped('e7', 'e8')).toBe(true);

    const cancelled = s().askPromotion({ from: 'e7', to: 'e8', color: 'w' });
    s().answerPromotion(null);
    await expect(cancelled).resolves.toBeNull();
    expect(isDropPending('e7', 'e8')).toBe(false);
  });
});
