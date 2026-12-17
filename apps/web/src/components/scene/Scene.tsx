'use client';

import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer, PerformanceMonitor, Sparkles, Stars } from '@react-three/drei';
import { Bloom, EffectComposer, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import { Suspense, useMemo, useRef, useState, type ReactNode } from 'react';
import { skyTexture } from './board/textures';
import { Board } from './board/Board';
import { BoardInput } from './board/BoardInput';
import { PromotionMenu } from './board/PromotionMenu';
import { PromotionBackdrop } from '@/components/game/PromotionPicker';
import { Candles } from './effects/Candles';
import { CheckAura } from './effects/CheckAura';
import { AnimatedPiece, DyingPiece } from './pieces/AnimatedPiece';
import { useAutoplay } from './game/useAutoplay';
import { useSceneStore } from './game/sceneStore';
import { cameraPosition, cameraView, FOV, type CameraView } from './game/camera';
import { angleDelta } from './game/motion';
import { squareToWorld } from './game/coords';
import { pressFromEvent } from './board/press';
import { SceneControls } from './SceneControls';

const BG = '#0a0c15';

/** Начальная позиция до первого кадра (вид из-за белых). */
const INITIAL_CAMERA = cameraPosition(cameraView('player', 'w', 16 / 9));

/** Скорость сближения с целевым видом: ~0.4 с на смену пресета или разворот (3D* §4). */
const CAMERA_RATE = 8;

/**
 * Камера без пользовательского управления (3D* §2): ни вращения, ни зума, ни панорамы мышью.
 * Вид задают пресет, ориентация и размер окна; смена плавная и прерываемая. Разворот за чёрных —
 * облёт вокруг доски по азимуту, а не прямой перелёт над ней.
 */
function CameraRig() {
  const camera = useThree((s) => s.camera);
  const preset = useSceneStore((s) => s.camera);
  const orientation = useSceneStore((s) => s.orientation);
  const aspect = useThree((s) => s.size.width / s.size.height);
  const goal = useMemo(() => cameraView(preset, orientation, aspect), [preset, orientation, aspect]);
  const view = useRef<CameraView | null>(null);
  const look = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, dt) => {
    const v = (view.current ??= { ...goal, target: [...goal.target] });
    const k = 1 - Math.exp(-CAMERA_RATE * Math.min(dt, 0.1));
    v.elevation += (goal.elevation - v.elevation) * k;
    v.azimuth += angleDelta(v.azimuth, goal.azimuth) * k;
    v.distance += (goal.distance - v.distance) * k;
    const [tx, ty, tz] = v.target;
    v.target = [tx + (goal.target[0] - tx) * k, ty + (goal.target[1] - ty) * k, tz + (goal.target[2] - tz) * k];
    camera.position.set(...cameraPosition(v));
    camera.lookAt(look.set(...v.target));
  });

  return null;
}

function Pieces() {
  const pieces = useSceneStore((s) => s.pieces);
  const captured = useSceneStore((s) => s.captured);
  const captureDelay = useSceneStore((s) => s.captureDelay);
  const captureFrom = useSceneStore((s) => s.captureFrom);
  const checked = useSceneStore((s) => s.checked);
  const mated = useSceneStore((s) => s.mated);
  const ply = useSceneStore((s) => s.ply);
  const onSquare = useSceneStore((s) => s.onSquare);
  const selected = useSceneStore((s) => s.input.selected);
  const checkedKing = checked ? pieces.find((p) => p.kind === 'k' && p.color === checked) : undefined;

  return (
    <>
      {pieces.map((p) => {
        const [x, z] = squareToWorld(p.square);
        return (
          <AnimatedPiece
            key={p.id}
            piece={p}
            // Волна появления от центра доски.
            spawnDelay={0.15 + Math.hypot(x, z) * 0.09}
            mated={mated && p.id === checkedKing?.id}
            lifted={p.square === selected}
            onSelect={onSquare ? pressFromEvent : undefined}
          />
        );
      })}
      {captured && (
        <DyingPiece key={`${captured.id}-${ply}`} piece={captured} attackFrom={captureFrom} delay={captureDelay} />
      )}
      {checkedKing && <CheckAura key={checkedKing.square} square={checkedKing.square} mated={mated} />}
    </>
  );
}

function Background() {
  const sky = useMemo(() => skyTexture(), []);
  return sky ? <primitive attach="background" object={sky} /> : <color attach="background" args={[BG]} />;
}

function World({ effects }: { effects: boolean }) {
  return (
    <>
      <Background />
      <fog attach="fog" args={[BG, 16, 38]} />

      {/* Свет: холодная «луна» из окна + тёплые свечи + отражения от световых панелей. */}
      <hemisphereLight args={['#7f93d6', '#2b1d10', 0.45]} />
      <directionalLight
        position={[-6, 11, 5]}
        intensity={2.1}
        color="#d6defc"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-6.5}
        shadow-camera-right={6.5}
        shadow-camera-top={6.5}
        shadow-camera-bottom={-6.5}
        shadow-camera-near={1}
        shadow-camera-far={30}
      />
      <spotLight position={[7, 6, -6]} angle={0.5} penumbra={0.8} intensity={60} color="#ffb070" />
      <Environment resolution={256} frames={1}>
        <Lightformer form="rect" intensity={2.2} color="#ffd9a8" position={[0, 6, -8]} scale={[10, 4, 1]} />
        <Lightformer form="rect" intensity={1.4} color="#9fb6ff" position={[-8, 4, 4]} rotation-y={Math.PI / 2} scale={[8, 3, 1]} />
        <Lightformer form="ring" intensity={1.6} color="#ffffff" position={[4, 8, 6]} scale={3} />
        <Lightformer form="rect" intensity={0.6} color="#ff9e57" position={[8, 2, 0]} rotation-y={-Math.PI / 2} scale={[6, 2, 1]} />
      </Environment>

      <Stars radius={60} depth={30} count={2500} factor={3} saturation={0.2} fade speed={0.4} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.745, 0]} receiveShadow>
        <circleGeometry args={[40, 64]} />
        <meshStandardMaterial color="#14131c" roughness={0.9} />
      </mesh>

      <Board />
      <BoardInput />
      <PromotionMenu />
      <Pieces />
      <Candles />
      <Sparkles count={70} scale={[11, 4, 11]} position={[0, 2, 0]} size={2.2} speed={0.25} opacity={0.6} color="#ffd89a" />

      {effects && (
        <EffectComposer multisampling={4}>
          <Bloom mipmapBlur luminanceThreshold={0.95} luminanceSmoothing={0.2} intensity={0.85} radius={0.7} />
          <Vignette offset={0.25} darkness={0.75} />
          <ToneMapping mode={ToneMappingMode.AGX} />
        </EffectComposer>
      )}
    </>
  );
}

function Autoplay() {
  useAutoplay();
  return null;
}

/** Пока открыто меню превращения, остальные клики заблокированы; клик мимо отменяет ход. */
function PromotionBlocker() {
  const open = useSceneStore((s) => s.promotion !== null);
  return open ? <PromotionBackdrop onCancel={() => useSceneStore.getState().answerPromotion(null)} /> : null;
}

interface SceneProps {
  /** demo — автопроигрывание витринной партии; play — доской управляет экран игры через sceneStore. */
  mode?: 'demo' | 'play';
  /** Панели поверх сцены в режиме play. */
  children?: ReactNode;
  /** WebGL-контекст потерян (сброс драйвера, нехватка памяти): родитель переключится на 2D. */
  onContextLost?: () => void;
}

export function Scene({ mode = 'demo', children, onContextLost }: SceneProps) {
  const [dpr, setDpr] = useState(1.75);
  const [effects, setEffects] = useState(true);

  return (
    <div className="scene-root">
      <Canvas
        shadows
        dpr={[1, dpr]}
        camera={{ position: INITIAL_CAMERA, fov: FOV, near: 0.1, far: 120 }}
        gl={{ antialias: false, powerPreference: 'high-performance' }}
        data-testid="scene-canvas"
        onCreated={({ gl }) => {
          // Перетаскивание фигуры пальцем не должно скроллить или масштабировать страницу.
          gl.domElement.style.touchAction = 'none';
          gl.domElement.addEventListener('webglcontextlost', () => onContextLost?.(), { once: true });
        }}
      >
        {/* На слабом железе сначала снижаем разрешение, потом выключаем пост-эффекты. */}
        <PerformanceMonitor
          onDecline={() => {
            if (dpr > 1) setDpr(1);
            else setEffects(false);
          }}
        />
        <Suspense fallback={null}>
          <World effects={effects} />
        </Suspense>
        <CameraRig />
      </Canvas>
      <PromotionBlocker />
      {mode === 'demo' ? (
        <>
          <Autoplay />
          <SceneControls />
        </>
      ) : (
        children
      )}
    </div>
  );
}
