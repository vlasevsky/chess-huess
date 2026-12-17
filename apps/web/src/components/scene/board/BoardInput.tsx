'use client';

import { useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { BOARD_TOP, DRAG_LIFT, squareToWorld, worldToSquare } from '../game/coords';
import { cancelDrag, movePointer, releasePointer, useDragStore } from '../game/dragStore';
import { useSettings } from '@/features/settings/settingsStore';
import { useSceneStore } from '../game/sceneStore';
import { pressFromEvent, setCursor } from './press';

export { worldToSquare };

const Y = BOARD_TOP + 0.004;

/** Невидимая плоскость для кликов по клеткам и подсветка: выбор, цели хода, последний ход. */
export function BoardInput() {
  const onSquare = useSceneStore((s) => s.onSquare);
  const { selected, targets } = useSceneStore((s) => s.input);
  const lastMove = useSceneStore((s) => s.lastMove);
  const pieces = useSceneStore((s) => s.pieces);
  const hover = useDragStore((s) => s.hover);
  // «Показывать доступные ходы» выкл. — цели не рисуем, но ход в них по-прежнему проходит.
  const showMoves = useSettings((s) => s.showMoves);
  const occupied = useMemo(() => new Set(pieces.map((p) => p.square)), [pieces]);

  if (!onSquare) return null;

  const down = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const sq = worldToSquare(e.point.x, e.point.z);
    if (sq) pressFromEvent(sq, e);
  };

  return (
    <group>
      <DragController />
      <mesh
        rotation-x={-Math.PI / 2}
        position={[0, Y, 0]}
        userData={{ boardInput: true }}
        onPointerDown={down}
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
      {/* Клетка, куда сядет перетаскиваемая фигура: только легальная цель. */}
      {showMoves && hover && hover !== selected && targets.includes(hover) && <Tile square={hover} color="#ffd27a" opacity={0.32} />}
      {showMoves &&
        targets.map((sq) => (occupied.has(sq) ? <Ring key={sq} square={sq} /> : <Dot key={sq} square={sq} />))}
    </group>
  );
}

const DRAG_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(BOARD_TOP + DRAG_LIFT));

/**
 * Ведёт перетаскивание: слушает указатель на всём окне (фигура не теряется, если курсор
 * ушёл с канваса), проецирует его на плоскость на высоте поднятой фигуры и отключает
 * вращение камеры, пока нажата фигура.
 */
function DragController() {
  const camera = useThree((s) => s.camera);
  const dom = useThree((s) => s.gl.domElement);
  const controls = useThree((s) => s.controls) as { enabled: boolean } | null;
  const pressed = useDragStore((s) => s.pressed);
  const dragging = useDragStore((s) => s.dragging);

  useEffect(() => {
    if (!controls || !pressed) return;
    controls.enabled = false;
    // camera-controls при выключении сбрасывает touch-action — без него мобильный браузер начнёт скролл.
    dom.style.touchAction = 'none';
    return () => {
      controls.enabled = true;
    };
  }, [controls, pressed, dom]);

  useEffect(() => {
    if (dragging) setCursor('grabbing');
  }, [dragging]);

  useEffect(() => {
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const hit = new THREE.Vector3();
    const project = (e: PointerEvent) => {
      const r = dom.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      return ray.ray.intersectPlane(DRAG_PLANE, hit);
    };
    const move = (e: PointerEvent) => {
      const p = project(e);
      movePointer({ pointerId: e.pointerId, x: e.clientX, y: e.clientY }, p, p ? worldToSquare(p.x, p.z) : null);
    };
    const up = (e: PointerEvent) => {
      const p = project(e);
      releasePointer({ pointerId: e.pointerId }, p ? worldToSquare(p.x, p.z) : null);
      setCursor('auto');
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancelDrag);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancelDrag);
      cancelDrag();
    };
  }, [camera, dom]);

  return null;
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
