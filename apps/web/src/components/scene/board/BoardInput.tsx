'use client';

import type { ThreeEvent } from '@react-three/fiber';
import { useMemo } from 'react';
import { BOARD_TOP, squareToWorld } from '../game/coords';
import { useSceneStore } from '../game/sceneStore';

const FILES = 'abcdefgh';
const Y = BOARD_TOP + 0.004;

/** Клетка по точке на доске (мировые X/Z). null — мимо доски. */
export function worldToSquare(x: number, z: number): string | null {
  const file = Math.floor(x + 4);
  const rank = Math.floor(4 - z);
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return `${FILES.charAt(file)}${rank + 1}`;
}

function setCursor(cursor: string) {
  if (typeof document !== 'undefined') document.body.style.cursor = cursor;
}

/** Невидимая плоскость для кликов по клеткам и подсветка: выбор, цели хода, последний ход. */
export function BoardInput() {
  const onSquare = useSceneStore((s) => s.onSquare);
  const { selected, targets } = useSceneStore((s) => s.input);
  const lastMove = useSceneStore((s) => s.lastMove);
  const pieces = useSceneStore((s) => s.pieces);
  const occupied = useMemo(() => new Set(pieces.map((p) => p.square)), [pieces]);

  if (!onSquare) return null;

  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const sq = worldToSquare(e.point.x, e.point.z);
    if (sq) onSquare(sq);
  };

  return (
    <group>
      <mesh
        rotation-x={-Math.PI / 2}
        position={[0, Y, 0]}
        onClick={click}
        onPointerOver={() => setCursor('pointer')}
        onPointerOut={() => setCursor('auto')}
      >
        <planeGeometry args={[8, 8]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {lastMove?.map((sq) => (
        <Tile key={`last-${sq}`} square={sq} color="#e8c766" opacity={0.28} />
      ))}
      {selected && <Tile square={selected} color="#7fd3ff" opacity={0.45} />}
      {targets.map((sq) =>
        occupied.has(sq) ? <Ring key={sq} square={sq} /> : <Dot key={sq} square={sq} />,
      )}
    </group>
  );
}

function Tile({ square, color, opacity }: { square: string; color: string; opacity: number }) {
  const [x, z] = squareToWorld(square);
  return (
    <mesh rotation-x={-Math.PI / 2} position={[x, Y + 0.001, z]} raycast={() => null}>
      <planeGeometry args={[0.94, 0.94]} />
      <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

function Dot({ square }: { square: string }) {
  const [x, z] = squareToWorld(square);
  return (
    <mesh rotation-x={-Math.PI / 2} position={[x, Y + 0.002, z]} raycast={() => null}>
      <circleGeometry args={[0.14, 32]} />
      <meshBasicMaterial color="#9fe3ff" transparent opacity={0.8} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

function Ring({ square }: { square: string }) {
  const [x, z] = squareToWorld(square);
  return (
    <mesh rotation-x={-Math.PI / 2} position={[x, Y + 0.002, z]} raycast={() => null}>
      <ringGeometry args={[0.38, 0.46, 48]} />
      <meshBasicMaterial color="#ff9a6b" transparent opacity={0.85} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}
