'use client';

import { Canvas, useThree } from '@react-three/fiber';
import { CameraControls, Environment, Lightformer, PerformanceMonitor, Sparkles, Stars } from '@react-three/drei';
import { Bloom, EffectComposer, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { skyTexture } from './board/textures';
import { Board } from './board/Board';
import { BoardInput } from './board/BoardInput';
import { PromotionMenu } from './board/PromotionMenu';
import { PromotionBackdrop } from '@/components/game/PromotionPicker';
import { Candles } from './effects/Candles';
import { CheckAura } from './effects/CheckAura';
import { AnimatedPiece, DyingPiece } from './pieces/AnimatedPiece';
import { useAutoplay } from './game/useAutoplay';
import { useSceneStore, type CameraPreset } from './game/sceneStore';
import { squareToWorld } from './game/coords';
import { pressFromEvent } from './board/press';
import { SceneControls } from './SceneControls';

const BG = '#0a0c15';

const FOV = 40;

const PRESETS: Record<CameraPreset, [number, number, number, number, number, number]> = {
  player: [0, 7.4, 9.4, 0, 0, 0.5],
  // Почти отвесно, но с наклоном к игроку: иначе при повороте за чёрных направление «вверх» не определено.
  top: [0, 14, 1.4, 0, 0, 0.9],
};
/** На узком (портретном) экране смотрим круче сверху: доска занимает больше высоты. */
const PORTRAIT_PLAYER: [number, number, number, number, number, number] = [0, 11, 5.2, 0, 0, 0.6];

/** Полуширина, которая должна влезть в кадр по горизонтали (доска + часть рамки). */
const FIT_HALF_WIDTH = 4.6;

/** Плавный перелёт камеры между пресетами; на узких экранах камера отъезжает, чтобы доска влезла по ширине. */
function CameraRig() {
  const ref = useRef<CameraControls>(null);
  const preset = useSceneStore((s) => s.camera);
  const orientation = useSceneStore((s) => s.orientation);
  const aspect = useThree((s) => s.size.width / s.size.height);
  const first = useRef(true);

  useEffect(() => {
    const portrait = aspect < 0.9;
    const base = portrait && preset === 'player' ? PORTRAIT_PLAYER : PRESETS[preset];
    // За чёрных — та же точка, повёрнутая на 180° вокруг центра доски.
    const flip = orientation === 'b' ? -1 : 1;
    const [x, y, z, tx, ty, tz] = [base[0] * flip, base[1], base[2] * flip, base[3] * flip, base[4], base[5] * flip];
    const dist = Math.hypot(x - tx, y - ty, z - tz);
    const halfFov = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const k = Math.max(1, FIT_HALF_WIDTH / (halfFov * aspect) / dist);
    ref.current?.setLookAt(tx + (x - tx) * k, ty + (y - ty) * k, tz + (z - tz) * k, tx, ty, tz, !first.current);
    first.current = false;
  }, [preset, aspect, orientation]);

  return (
    <CameraControls
      ref={ref}
      makeDefault
      minDistance={6}
      maxDistance={40}
      maxPolarAngle={Math.PI / 2.25}
      truckSpeed={0}
      smoothTime={0.6}
    />
  );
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
        camera={{ position: PRESETS.player.slice(0, 3) as [number, number, number], fov: FOV, near: 0.1, far: 120 }}
        gl={{ antialias: false, powerPreference: 'high-performance' }}
        data-testid="scene-canvas"
        onCreated={({ gl }) => {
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
