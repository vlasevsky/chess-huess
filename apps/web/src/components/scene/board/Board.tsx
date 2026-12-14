'use client';

import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { BOARD_TOP, squareToWorld } from '../game/coords';
import { stoneTexture } from '../pieces/materials';
import { borderTexture } from './textures';

const INLAY = 8.12; // золотая подложка под клетками — видна в швах
const OUTER = 9.7; // каменная плита
const TILE = 0.965;

const SQUARES = Array.from({ length: 64 }, (_, i) => {
  const file = i % 8;
  const rank = Math.floor(i / 8);
  return { square: `${'abcdefgh'.charAt(file)}${rank + 1}`, light: (file + rank) % 2 === 1 };
});

function Tiles({ light }: { light: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const squares = useMemo(() => SQUARES.filter((s) => s.light === light), [light]);
  const material = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        map: light ? stoneTexture('#e6dfd0', '#9a9cab', 3, 256, 6) : stoneTexture('#24232c', '#46526a', 5, 256, 6),
        roughness: light ? 0.32 : 0.42,
        clearcoat: 0.6,
        clearcoatRoughness: 0.25,
      }),
    [light],
  );

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    squares.forEach(({ square }, i) => {
      const [x, z] = squareToWorld(square);
      // Поворачиваем текстуру каждой клетки, чтобы прожилки не повторялись.
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ((i * 7) % 4) * (Math.PI / 2));
      m.compose(new THREE.Vector3(x, BOARD_TOP / 2, z), q, new THREE.Vector3(1, 1, 1));
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [squares]);

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, squares.length]} material={material} receiveShadow>
      <boxGeometry args={[TILE, BOARD_TOP, TILE]} />
    </instancedMesh>
  );
}

/** Каменная плита с золотой инкрустацией, мраморными клетками и светящимися рунами по краю. */
export function Board() {
  const border = useMemo(() => borderTexture(OUTER - 0.1, INLAY), []);
  const runeMaterial = useRef<THREE.MeshStandardMaterial>(null);
  const slabMap = useMemo(() => stoneTexture('#2a2833', '#3b3a4a', 17, 512), []);

  // Руны медленно «дышат».
  useFrame(({ clock }) => {
    if (runeMaterial.current) {
      runeMaterial.current.emissiveIntensity = 1.5 + Math.sin(clock.elapsedTime * 1.3) * 0.35;
    }
  });

  return (
    <group>
      {/* Плита и цоколь */}
      <mesh position={[0, -0.25, 0]} receiveShadow castShadow>
        <boxGeometry args={[OUTER, 0.5, OUTER]} />
        <meshStandardMaterial map={slabMap} roughness={0.75} metalness={0.05} />
      </mesh>
      <mesh position={[0, -0.62, 0]} receiveShadow>
        <boxGeometry args={[OUTER + 0.5, 0.24, OUTER + 0.5]} />
        <meshStandardMaterial map={slabMap} color="#9a96a8" roughness={0.85} />
      </mesh>
      {/* Золотой кант по краю плиты */}
      <mesh position={[0, -0.005, 0]}>
        <boxGeometry args={[OUTER + 0.02, 0.02, OUTER + 0.02]} />
        <meshStandardMaterial color="#b8913f" metalness={1} roughness={0.35} />
      </mesh>
      <mesh position={[0, 0.004, 0]} receiveShadow>
        <boxGeometry args={[OUTER - 0.06, 0.008, OUTER - 0.06]} />
        <meshStandardMaterial map={slabMap} roughness={0.7} />
      </mesh>
      {/* Золотая подложка: видна в швах между клетками */}
      <mesh position={[0, 0.015, 0]} receiveShadow>
        <boxGeometry args={[INLAY, 0.02, INLAY]} />
        <meshStandardMaterial color="#c9a54a" metalness={1} roughness={0.55} />
      </mesh>
      <Tiles light />
      <Tiles light={false} />
      {/* Руны и координаты */}
      {border && (
        <mesh position={[0, 0.0095, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[OUTER - 0.1, OUTER - 0.1]} />
          <meshStandardMaterial
            ref={runeMaterial}
            color="#f0cf86"
            map={border}
            emissive="#ffc35c"
            emissiveMap={border}
            emissiveIntensity={1.5}
            transparent
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      )}
    </group>
  );
}
