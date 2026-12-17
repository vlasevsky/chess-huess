import { describe, expect, it } from 'vitest';
import { cameraPosition, cameraView } from './camera';

const deg = (r: number) => (r * 180) / Math.PI;

describe('камера сцены (3D* §2)', () => {
  it('из-за игрока наклон 55°–70° на широком и узком экране', () => {
    for (const aspect of [16 / 9, 4 / 3, 21 / 9, 9 / 16]) {
      const e = deg(cameraView('player', 'w', aspect).elevation);
      expect(e).toBeGreaterThanOrEqual(55);
      expect(e).toBeLessThanOrEqual(70);
    }
  });

  it('за чёрных — та же камера, развёрнутая на 180° вокруг центра доски', () => {
    const w = cameraPosition(cameraView('player', 'w', 16 / 9));
    const b = cameraPosition(cameraView('player', 'b', 16 / 9));
    expect(b[0]).toBeCloseTo(-w[0]);
    expect(b[1]).toBeCloseTo(w[1]);
    expect(b[2]).toBeCloseTo(-w[2]);
    expect(w[2]).toBeGreaterThan(0); // белые у +Z
  });

  it('на узком экране камера отъезжает, чтобы доска влезла по ширине', () => {
    const wide = cameraView('player', 'w', 16 / 9).distance;
    const narrow = cameraView('player', 'w', 1).distance;
    expect(narrow).toBeGreaterThan(wide);
  });
});

describe('камера: рамка в кадре', () => {
  it('на 1280×720 и в портрете камера дальше, чем на квадратном экране', () => {
    const d = (a: number) => cameraView('player', 'w', a).distance;
    expect(d(9 / 16)).toBeGreaterThan(d(1280 / 720));
    expect(d(1280 / 720)).toBeGreaterThanOrEqual(12);
  });
});
