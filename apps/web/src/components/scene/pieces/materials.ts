/**
 * Материалы двух армий (docs/art-direction.md):
 *  - «Светлый орден»: мрамор, серебро, голубое свечение;
 *  - «Сумеречный орден»: обсидиан, бронза, янтарное свечение.
 * Текстуры камня рисуются в canvas при загрузке — без внешних файлов.
 */
import * as THREE from 'three';
import type { PieceColor } from '../game/boardState';

export type PieceSet = 'light-order' | 'dusk-order';

export const SET_BY_COLOR: Record<PieceColor, PieceSet> = { w: 'light-order', b: 'dusk-order' };

export const GLOW_COLOR: Record<PieceSet, string> = {
  'light-order': '#7cc6ff',
  'dusk-order': '#ffa23a',
};

export interface PieceMaterials {
  stone: THREE.MeshPhysicalMaterial;
  trim: THREE.MeshStandardMaterial;
  glow: THREE.MeshStandardMaterial;
}

/** Детерминированный ГПСЧ: одинаковые текстуры при каждой загрузке. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/** Канвас с прожилками мрамора. base/vein — цвета фона и прожилок. */
export function stoneTexture(
  base: string,
  vein: string,
  seed: number,
  size = 512,
  veins = 14,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const rand = rng(seed);

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  // Мягкие облака оттенка.
  for (let i = 0; i < 40; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 40 + rand() * 140;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `${vein}14`);
    g.addColorStop(1, `${vein}00`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Прожилки: ломаные кривые, тянутся по диагонали и бесшовно переносятся.
  ctx.lineCap = 'round';
  for (let i = 0; i < veins; i++) {
    let x = rand() * size;
    let y = rand() * size;
    let angle = rand() * Math.PI * 2;
    const width = 0.4 + rand() * 2.2;
    ctx.strokeStyle = `${vein}${Math.floor(60 + rand() * 120).toString(16).padStart(2, '0')}`;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let j = 0; j < 60; j++) {
      angle += (rand() - 0.5) * 0.7;
      x += Math.cos(angle) * 9;
      y += Math.sin(angle) * 9;
      if (x < 0 || x > size || y < 0 || y > size) {
        x = (x + size) % size;
        y = (y + size) % size;
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

const cache = new Map<PieceSet, PieceMaterials>();

export function getPieceMaterials(set: PieceSet): PieceMaterials {
  const hit = cache.get(set);
  if (hit) return hit;

  const light = set === 'light-order';
  const glowColor = GLOW_COLOR[set];
  const map = light
    ? stoneTexture('#efe9dd', '#7a849c', 11)
    : stoneTexture('#141219', '#6b4a2c', 29);

  const materials: PieceMaterials = {
    stone: new THREE.MeshPhysicalMaterial({
      color: light ? '#ffffff' : '#c9c2d6',
      map,
      roughness: light ? 0.38 : 0.16,
      metalness: light ? 0 : 0.15,
      clearcoat: light ? 0.35 : 1,
      clearcoatRoughness: light ? 0.4 : 0.08,
      sheen: light ? 0.3 : 0,
      sheenColor: new THREE.Color(glowColor),
    }),
    trim: new THREE.MeshStandardMaterial({
      color: light ? '#d7dde6' : '#c28a45',
      metalness: 1,
      roughness: light ? 0.28 : 0.34,
    }),
    glow: new THREE.MeshStandardMaterial({
      color: glowColor,
      emissive: glowColor,
      emissiveIntensity: 2.4,
      toneMapped: false,
    }),
  };
  cache.set(set, materials);
  return materials;
}
