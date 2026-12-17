'use client';

import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { BoardPiece } from '../game/boardState';
import { BOARD_TOP, DRAG_LIFT, squareToWorld, worldToSquare } from '../game/coords';
import { useDragStore, dragPoint, resolvePressSquare } from '../game/dragStore';
import { isDropPending, wasDropped } from '../game/drop';
import { useSceneStore } from '../game/sceneStore';
import {
  angleDelta,
  arcHeight,
  clamp01,
  DROP_SETTLE,
  easeInOutCubic,
  easeOutBack,
  moveDuration,
  squareDistance,
  TURN_DELAY,
} from '../game/motion';
import { CaptureBurst } from '../effects/CaptureBurst';
import { getPieceMaterials, GLOW_COLOR, SET_BY_COLOR, type PieceMaterials } from './materials';
import { PieceModel } from './PieceModel';

interface Motion {
  from: string;
  to: string;
  /** Время старта по часам сцены; null — ещё не стартовали (ждём первый кадр). */
  start: number | null;
  duration: number;
  arc: number;
  /** Пауза на разворот перед стартом. */
  delay: number;
  /** Старт не с клетки, а из текущего положения (фигуру бросили мышью над целью). */
  origin: THREE.Vector3 | null;
}

/**
 * Фигура «смотрит» на соперника: белые — к −Z, чёрные — к +Z.
 * Коня разворачиваем вполоборота, чтобы со стороны игрока читался силуэт головы.
 */
const restYaw = (color: BoardPiece['color'], kind: BoardPiece['kind'], square: string) => {
  const facing = color === 'w' ? Math.PI / 2 : -Math.PI / 2;
  if (kind !== 'n') return facing;
  // Голова коня повёрнута к центру доски.
  return facing + (squareToWorld(square)[0] < 0 ? 0.75 : -0.75);
};

/** Шаг на основе частоты кадров: одинаково плавно на 60 и 144 Гц. */
const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

interface AnimatedPieceProps {
  piece: BoardPiece;
  /** Задержка появления при новой партии (волна от центра). */
  spawnDelay: number;
  mated?: boolean;
  /** Выбрана для хода: приподнята над доской. */
  lifted?: boolean;
  /** Нажатие на фигуру = нажатие на её клетку (с хитбоксом по основанию). */
  onSelect?: (square: string, e: ThreeEvent<PointerEvent>) => void;
}

const LIFT = 0.3;

/**
 * Клетка под точкой нажатия на плоскости доски (из пересечений луча), если луч дошёл до доски.
 * Плоскость ввода помечена `userData.boardInput`.
 */
function boardSquareUnder(e: ThreeEvent<PointerEvent>): string | null {
  const hit = e.intersections.find((i) => i.object.userData.boardInput === true);
  return hit ? worldToSquare(hit.point.x, hit.point.z) : null;
}

const occupied = (sq: string) => useSceneStore.getState().pieces.some((p) => p.square === sq);

/** Мягкая контактная тень: радиальный градиент, один на все фигуры. */
let shadowTexture: THREE.Texture | null = null;
function getShadowTexture(): THREE.Texture | null {
  if (shadowTexture || typeof document === 'undefined') return shadowTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,1)');
  g.addColorStop(0.45, 'rgba(0,0,0,0.55)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  shadowTexture = new THREE.CanvasTexture(c);
  return shadowTexture;
}

export function AnimatedPiece({ piece, spawnDelay, mated = false, lifted = false, onSelect }: AnimatedPieceProps) {
  const lift = useRef(0);
  const outer = useRef<THREE.Group>(null);
  const inner = useRef<THREE.Group>(null);
  const motion = useRef<Motion | null>(null);
  const lastSquare = useRef(piece.square);
  const born = useRef<number | null>(null);
  const yaw = useRef(restYaw(piece.color, piece.kind, piece.square));
  const landedAt = useRef<number | null>(null);
  const matedAt = useRef<number | null>(null);
  /** Где фигура нарисована в прошлом кадре: от неё стартуют дроп и возврат. */
  const pos = useRef<THREE.Vector3 | null>(null);
  /** После перетаскивания фигура плавно возвращается/садится на клетку. */
  const returning = useRef(false);
  const shadow = useRef<THREE.Mesh>(null);
  const shadowMap = useMemo(() => getShadowTexture(), []);

  // Новая клетка — запускаем перемещение от текущей.
  useEffect(() => {
    if (lastSquare.current === piece.square) return;
    const from = lastSquare.current;
    const to = piece.square;
    lastSquare.current = to;
    // Брошенная над целью фигура просто садится на клетку — без разворота и перелёта.
    const drop = wasDropped(from, to) && pos.current !== null;
    returning.current = false;
    motion.current = {
      from,
      to,
      start: null,
      duration: drop ? DROP_SETTLE : moveDuration(from, to),
      arc: drop ? 0 : arcHeight(piece.kind, squareDistance(from, to)),
      delay: drop ? 0 : TURN_DELAY,
      origin: drop ? pos.current!.clone() : null,
    };
  }, [piece.square, piece.kind]);

  useFrame(({ clock }, dt) => {
    const g = outer.current;
    const body = inner.current;
    if (!g || !body) return;
    const now = clock.elapsedTime;
    born.current ??= now;

    // Появление: фигура вырастает из доски с лёгким перелётом масштаба.
    const spawnT = clamp01((now - born.current - spawnDelay) / 0.6);
    const spawnScale = spawnT <= 0 ? 0.0001 : easeOutBack(spawnT, 1.2);

    let [x, z] = squareToWorld(lastSquare.current);
    lift.current += ((lifted ? LIFT : 0) - lift.current) * damp(12, dt);
    let y = BOARD_TOP + lift.current;
    let lean = 0;
    let targetYaw = restYaw(piece.color, piece.kind, lastSquare.current);
    const dragged = useDragStore.getState().dragging === lastSquare.current;
    // Пешку бросили на клетку превращения: висит над ней, пока открыто меню.
    const promo = useSceneStore.getState().promotion;
    const held =
      promo !== null && promo.from === lastSquare.current && isDropPending(promo.from, promo.to) ? promo.to : null;
    const cur = (pos.current ??= new THREE.Vector3(x, y, z));

    const m = motion.current;
    if (m) {
      m.start ??= now;
      const [x1, z1] = squareToWorld(m.to);
      const t = clamp01((now - m.start - m.delay) / m.duration);
      if (m.origin) {
        // Посадка после дропа: из точки отпускания на клетку, мягкое торможение.
        const p = 1 - (1 - t) ** 3;
        x = m.origin.x + (x1 - m.origin.x) * p;
        z = m.origin.z + (z1 - m.origin.z) * p;
        y = m.origin.y + (y - m.origin.y) * p;
      } else {
        const [x0, z0] = squareToWorld(m.from);
        targetYaw = Math.atan2(-(z1 - z0), x1 - x0);
        const p = easeInOutCubic(t);
        x = x0 + (x1 - x0) * p;
        z = z0 + (z1 - z0) * p;
        y += Math.sin(Math.PI * t) * m.arc;
      }
      // Наклон вперёд по скорости: разгон — наклон, торможение — выпрямление.
      lean = Math.sin(Math.PI * t) * (piece.kind === 'n' ? 0.25 : 0.12);
      if (t >= 1) {
        motion.current = null;
        landedAt.current = now;
      }
    } else if (dragged) {
      // Плавное следование за курсором: почти 1:1, без «резинки».
      const k = damp(30, dt);
      cur.x += (dragPoint.x - cur.x) * k;
      cur.z += (dragPoint.z - cur.z) * k;
      cur.y += (BOARD_TOP + DRAG_LIFT - cur.y) * damp(18, dt);
      [x, y, z] = [cur.x, cur.y, cur.z];
      returning.current = true;
    } else if (held) {
      const [hx, hz] = squareToWorld(held);
      const k = damp(16, dt);
      x = cur.x + (hx - cur.x) * k;
      y = cur.y + (BOARD_TOP + LIFT - cur.y) * k;
      z = cur.z + (hz - cur.z) * k;
      returning.current = true;
    } else if (returning.current) {
      // Нелегальный дроп или отмена — фигура возвращается на свою клетку.
      const k = damp(16, dt);
      x = cur.x + (x - cur.x) * k;
      y = cur.y + (y - cur.y) * k;
      z = cur.z + (z - cur.z) * k;
      if (Math.hypot(x - cur.x, y - cur.y, z - cur.z) < 0.002) returning.current = false;
    }
    cur.set(x, y, z);

    // Приземление: короткое «приседание».
    let squash = 1;
    if (landedAt.current !== null) {
      const lt = (now - landedAt.current) / 0.32;
      if (lt >= 1) landedAt.current = null;
      else squash = 1 - Math.sin(Math.PI * lt) * 0.08 * (1 - lt);
    }

    // Мат: король медленно опрокидывается.
    let topple = 0;
    if (mated) {
      matedAt.current ??= now + 0.9;
      topple = easeInOutCubic(clamp01((now - matedAt.current) / 1.4)) * 1.25;
    } else {
      matedAt.current = null;
    }

    yaw.current += angleDelta(yaw.current, targetYaw) * damp(m ? 14 : 6, dt);

    g.position.set(x, y, z);
    g.rotation.y = yaw.current;
    body.rotation.z = -lean - topple;
    body.scale.set(spawnScale * (2 - squash), spawnScale * squash, spawnScale * (2 - squash));

    // Контактная тень: видна, когда фигура над доской; чем выше, тем шире и бледнее.
    const sh = shadow.current;
    if (sh) {
      const h = Math.max(0, y - BOARD_TOP);
      const strength = clamp01(h / 0.25);
      sh.visible = strength > 0.01 && spawnScale > 0.5;
      // Над подсветкой клеток (Y+0.002), но под фигурой.
      sh.position.set(x, BOARD_TOP + 0.008, z);
      sh.scale.setScalar(0.85 + h * 0.45);
      (sh.material as THREE.MeshBasicMaterial).opacity = strength * (0.8 - Math.min(0.25, h * 0.3));
    }
  });

  return (
    <>
      <group
        ref={outer}
        onPointerDown={
          onSelect
            ? (e) => {
                if (e.button !== 0) return;
                e.stopPropagation();
                // Хитбокс по основанию: занятая клетка под курсором важнее верхушки ближней фигуры.
                const square = resolvePressSquare(piece.square, boardSquareUnder(e), occupied);
                onSelect(square, e);
              }
            : undefined
        }
      >
        <group ref={inner}>
          <PieceModel color={piece.color} kind={piece.kind} />
        </group>
      </group>
      <mesh ref={shadow} rotation-x={-Math.PI / 2} visible={false} raycast={() => null} renderOrder={1}>
        <planeGeometry args={[0.9, 0.9]} />
        <meshBasicMaterial map={shadowMap} color="#000000" transparent opacity={0} depthWrite={false} toneMapped={false} />
      </mesh>
    </>
  );
}

interface DyingPieceProps {
  piece: BoardPiece;
  /** Клетка, откуда пришёл атакующий: жертву отбрасывает в ту же сторону. */
  attackFrom: string;
  /** Через сколько секунд по нему «ударят». */
  delay: number;
}

const DEATH_TIME = 0.95;

/** Взятая фигура: от удара отлетает назад, опрокидывается, вспыхивает и рассыпается в искры. */
export function DyingPiece({ piece, attackFrom, delay }: DyingPieceProps) {
  const outer = useRef<THREE.Group>(null);
  const pivot = useRef<THREE.Group>(null);
  const start = useRef<number | null>(null);
  const set = SET_BY_COLOR[piece.color];

  // Свои прозрачные копии материалов, чтобы плавно растворить только эту фигуру.
  const materials = useMemo<PieceMaterials>(() => {
    const base = getPieceMaterials(set);
    const fade = <M extends THREE.Material>(m: M) => {
      const c = m.clone() as M;
      c.transparent = true;
      return c;
    };
    return { stone: fade(base.stone), trim: fade(base.trim), glow: fade(base.glow) };
  }, [set]);

  useEffect(
    () => () => {
      materials.stone.dispose();
      materials.trim.dispose();
      materials.glow.dispose();
    },
    [materials],
  );

  const [x, z] = squareToWorld(piece.square);
  const [ax, az] = squareToWorld(attackFrom);
  // Направление удара: локальная +X внешней группы смотрит от атакующего к жертве.
  const attackYaw = Math.atan2(-(z - az), x - ax);

  useFrame(({ clock }) => {
    const g = outer.current;
    const p = pivot.current;
    if (!g || !p) return;
    start.current ??= clock.elapsedTime;
    const t = clock.elapsedTime - start.current - delay;
    if (t < 0) return;
    const k = clamp01(t / DEATH_TIME);
    const push = 1 - (1 - k) ** 3;
    const dx = Math.cos(attackYaw) * push * 0.55;
    const dz = -Math.sin(attackYaw) * push * 0.55;
    g.position.set(x + dx, BOARD_TOP + Math.sin(Math.PI * Math.min(1, k * 1.6)) * 0.14 - k * k * 0.3, z + dz);
    // Дрожь от удара + опрокидывание прочь от атакующего.
    const shake = t < 0.18 ? Math.sin(t * 110) * 0.08 * (1 - t / 0.18) : 0;
    p.rotation.z = -(easeInOutCubic(Math.min(1, k * 1.4)) * 1.2) + shake;
    p.scale.setScalar(1 - easeInOutCubic(k) * 0.45);
    const opacity = k < 0.35 ? 1 : 1 - (k - 0.35) / 0.65;
    materials.stone.opacity = opacity;
    materials.trim.opacity = opacity;
    materials.glow.opacity = opacity;
    materials.glow.emissiveIntensity = 2.4 + Math.max(0, 1 - t * 2.5) * 10;
    g.visible = k < 1;
  });

  return (
    <>
      <group ref={outer} position={[x, BOARD_TOP, z]} rotation={[0, attackYaw, 0]}>
        <group ref={pivot}>
          <group rotation={[0, restYaw(piece.color, piece.kind, piece.square) - attackYaw, 0]}>
            <PieceModel color={piece.color} kind={piece.kind} materials={materials} />
          </group>
        </group>
      </group>
      <CaptureBurst position={[x, BOARD_TOP + 0.35, z]} color={GLOW_COLOR[set]} delay={delay} />
    </>
  );
}
