'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

const COUNT = 120;
const LIFE = 1.3;

let sprite: THREE.Texture | null = null;
/** Мягкая круглая точка для частиц (рисуется один раз). */
export function glowSprite(): THREE.Texture | null {
  if (sprite || typeof document === 'undefined') return sprite;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  sprite = new THREE.CanvasTexture(c);
  return sprite;
}

interface CaptureBurstProps {
  position: [number, number, number];
  color: string;
  delay: number;
}

/** Искры и каменная пыль при взятии: разлетаются, оседают под «гравитацией» и гаснут. */
export function CaptureBurst({ position, color, delay }: CaptureBurstProps) {
  const points = useRef<THREE.Points>(null);
  const start = useRef<number | null>(null);

  const { geometry, velocity, material } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(COUNT * 3);
    const vel = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = 0.6 + Math.random() * 2.2;
      const out = 0.4 + Math.random() * 1.6;
      vel[i * 3] = Math.cos(a) * out;
      vel[i * 3 + 1] = up;
      vel[i * 3 + 2] = Math.sin(a) * out;
      pos[i * 3 + 1] = (Math.random() - 0.3) * 0.5;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      // Цвет «ярче белого» — его подхватывает bloom.
      color: new THREE.Color(color).multiplyScalar(3),
      size: 0.15,
      map: glowSprite(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0,
      toneMapped: false,
    });
    return { geometry: geo, velocity: vel, material: mat };
  }, [color]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useFrame(({ clock }, dt) => {
    start.current ??= clock.elapsedTime;
    const t = clock.elapsedTime - start.current - delay;
    if (t < 0 || t > LIFE) {
      material.opacity = 0;
      return;
    }
    const pos = geometry.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const step = Math.min(dt, 1 / 30);
    for (let i = 0; i < COUNT * 3; i += 3) {
      const vy = (velocity[i + 1] ?? 0) - 3.2 * step;
      velocity[i + 1] = vy;
      arr[i] = (arr[i] ?? 0) + (velocity[i] ?? 0) * step;
      arr[i + 1] = Math.max(-0.33, (arr[i + 1] ?? 0) + vy * step);
      arr[i + 2] = (arr[i + 2] ?? 0) + (velocity[i + 2] ?? 0) * step;
    }
    pos.needsUpdate = true;
    material.opacity = 1 - t / LIFE;
    material.size = 0.15 * (1 - t / (LIFE * 1.5));
  });

  return <points ref={points} position={position} geometry={geometry} material={material} frustumCulled={false} />;
}
