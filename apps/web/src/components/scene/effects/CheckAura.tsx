'use client';

import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { BOARD_TOP, squareToWorld } from '../game/coords';
import { runeRingTexture } from '../board/textures';

interface CheckAuraProps {
  square: string;
  /** Мат — кольцо горит ровно и тускнеет, шах — пульсирует. */
  mated: boolean;
}

/** Пульсирующий круг рун под королём, которому объявлен шах. */
export function CheckAura({ square, mated }: CheckAuraProps) {
  const mesh = useRef<THREE.Mesh>(null);
  const [x, z] = squareToWorld(square);
  const material = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#ff4a3d',
        map: runeRingTexture(),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    [],
  );

  useFrame(({ clock }) => {
    const m = mesh.current;
    if (!m) return;
    const t = clock.elapsedTime;
    const pulse = mated ? 0.6 : 0.65 + Math.sin(t * 6) * 0.35;
    material.opacity = pulse;
    material.color.setRGB(2.2 * pulse, 0.5 * pulse, 0.35 * pulse);
    m.rotation.z = t * 0.6;
    m.scale.setScalar(1 + (mated ? 0 : Math.sin(t * 6) * 0.04));
  });

  return (
    <mesh ref={mesh} position={[x, BOARD_TOP + 0.004, z]} rotation={[-Math.PI / 2, 0, 0]} material={material}>
      <planeGeometry args={[1.05, 1.05]} />
    </mesh>
  );
}
