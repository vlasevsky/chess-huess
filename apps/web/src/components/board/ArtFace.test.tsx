import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PIECE_SKINS, useInventoryStore } from '@/features/inventory/inventoryStore';
import { facePatchUrl } from './ArtFace';
import { MonsterPiece, type PieceAnimState } from './MonsterPiece';

const SETS = PIECE_SKINS.filter((s) => s.id !== 'fluffy').map((s) => s.id);
const KINDS = ['p', 'n', 'b', 'r', 'q', 'k'] as const;
const EMOTIONS: PieceAnimState[] = ['selected', 'threatened', 'triumph', 'excited', 'check', 'mate', 'vanishing'];

afterEach(() => act(() => useInventoryStore.setState({ pieces: 'fluffy' })));

describe('эмоции купленных наборов (CHE-173)', () => {
  it.each(SETS)('%s: у каждой фигуры есть лицо на каждую эмоцию, в покое — лицо художника', (set) => {
    act(() => useInventoryStore.setState({ pieces: set }));
    for (const color of ['w', 'b'] as const) {
      for (const kind of KINDS) {
        const { container, rerender, unmount } = render(<MonsterPiece color={color} kind={kind} pieceId="x" />);
        expect(container.querySelector('.mp-face')).toBeNull();
        for (const state of EMOTIONS) {
          rerender(<MonsterPiece color={color} kind={kind} pieceId="x" state={state} />);
          expect(container.querySelector(`.mp-face[data-emotion=${state}] :is(path, circle)`)).not.toBeNull();
        }
        unmount();
      }
    }
  });

  it('файлы заплаток лица лежат на месте', () => {
    const urls = SETS.flatMap((s) => (['w', 'b'] as const).flatMap((c) => KINDS.map((k) => facePatchUrl(s, c, k)))).filter((u) => u !== null);
    expect(urls.length).toBe(30);
    expect(urls.filter((u) => !existsSync(join(process.cwd(), 'public', u.split('?')[0]!)))).toEqual([]);
  });
});
