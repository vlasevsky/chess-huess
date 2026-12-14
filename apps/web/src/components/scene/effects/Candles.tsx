'use client';

import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

const COUNT = 18;

interface Candle {
  x: number;
  z: number;
  y: number;
  height: number;
  phase: number;
}

/** Парящие свечи вокруг доски. Два InstancedMesh (воск и пламя) — 2 draw call на все свечи. */
export function Candles() {
  const wax = useRef<THREE.InstancedMesh>(null);
  const flame = useRef<THREE.InstancedMesh>(null);
  const light = useRef<THREE.PointLight>(null);

  const candles = useMemo<Candle[]>(() => {
    const out: Candle[] = [];
    for (let i = 0; i < COUNT; i++) {
      // Дуга позади и по бокам доски (не между игроком и доской), без видимой сетки.
      const a = Math.PI * (1.05 + (i / (COUNT - 1)) * 0.9) + Math.sin(i * 12.9898) * 0.05;
      const r = 6.6 + (i % 3) * 1.2;
      out.push({
        x: Math.cos(a) * r,
        z: Math.sin(a) * r * 0.9 - 0.5,
        y: 2.2 + ((i * 37) % 10) / 4,
        height: 0.35 + ((i * 13) % 5) * 0.08,
        phase: i * 1.7,
      });
    }
    return out;
  }, []);

  const flameMaterial = useMemo(
    () => new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 4.5, 1.4), toneMapped: false }),
    [],
  );

  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    candles.forEach((c, i) => {
      m.makeScale(1, c.height, 1).setPosition(c.x, c.y, c.z);
      wax.current?.setMatrixAt(i, m);
    });
    if (wax.current) wax.current.instanceMatrix.needsUpdate = true;
  }, [candles]);

  const tmp = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const w = wax.current;
    const f = flame.current;
    if (!w || !f) return;
    candles.forEach((c, i) => {
      const bob = Math.sin(t * 0.8 + c.phase) * 0.12;
      tmp.position.set(c.x, c.y + bob, c.z);
      tmp.scale.set(1, c.height, 1);
      tmp.rotation.set(0, 0, 0);
      tmp.updateMatrix();
      w.setMatrixAt(i, tmp.matrix);
      const flicker = 1 + Math.sin(t * 13 + c.phase * 3) * 0.12 + Math.sin(t * 23 + c.phase) * 0.08;
      tmp.position.set(c.x, c.y + bob + c.height / 2 + 0.07, c.z);
      tmp.scale.set(flicker * 0.8, flicker * 1.8, flicker * 0.8);
      tmp.rotation.set(Math.sin(t * 3 + c.phase) * 0.12, 0, 0);
      tmp.updateMatrix();
      f.setMatrixAt(i, tmp.matrix);
    });
    w.instanceMatrix.needsUpdate = true;
    f.instanceMatrix.needsUpdate = true;
    if (light.current) light.current.intensity = 22 + Math.sin(t * 9) * 2 + Math.sin(t * 17) * 1.5;
  });

  return (
    <group>
      <instancedMesh ref={wax} args={[undefined, undefined, COUNT]}>
        <cylinderGeometry args={[0.06, 0.07, 1, 10]} />
        <meshStandardMaterial color="#efe3c8" roughness={0.6} emissive="#ffb35c" emissiveIntensity={0.15} />
      </instancedMesh>
      <instancedMesh ref={flame} args={[undefined, undefined, COUNT]} material={flameMaterial}>
        <sphereGeometry args={[0.05, 8, 6]} />
      </instancedMesh>
      {/* Один общий тёплый свет «от свечей» вместо 18 источников — дёшево. */}
      <pointLight ref={light} position={[0, 4.2, 0]} color="#ffb366" intensity={22} distance={22} decay={1.6} />
    </group>
  );
}
