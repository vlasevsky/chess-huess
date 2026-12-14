import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { PieceKind } from '../game/boardState';
import { getPieceGeometry, triangleCount } from './geometry';

const KINDS: PieceKind[] = ['p', 'n', 'b', 'r', 'q', 'k'];

const bounds = (kind: PieceKind) => {
  const g = getPieceGeometry(kind);
  const box = new THREE.Box3();
  for (const part of [g.stone, g.trim, g.glow]) {
    if (!part) continue;
    part.computeBoundingBox();
    if (part.boundingBox) box.union(part.boundingBox);
  }
  return box;
};

describe('процедурные фигуры', () => {
  it.each(KINDS)('%s: укладывается в бюджет 5k треугольников (docs/stack.md)', (kind) => {
    expect(triangleCount(getPieceGeometry(kind))).toBeLessThan(5000);
  });

  it.each(KINDS)('%s: стоит на y=0 и помещается в клетку', (kind) => {
    const box = bounds(kind);
    expect(box.min.y).toBeCloseTo(0, 3);
    expect(box.max.x - box.min.x).toBeLessThan(1);
    expect(box.max.z - box.min.z).toBeLessThan(1);
  });

  it('силуэты различимы по высоте: пешка < ладья < слон < ферзь < король', () => {
    const h = (k: PieceKind) => bounds(k).max.y;
    expect(h('p')).toBeLessThan(h('r'));
    expect(h('r')).toBeLessThan(h('b'));
    expect(h('b')).toBeLessThan(h('q'));
    expect(h('q')).toBeLessThan(h('k'));
  });

  it('геометрия кэшируется: одна на все фигуры типа', () => {
    expect(getPieceGeometry('q')).toBe(getPieceGeometry('q'));
  });
});
