'use client';

import { Canvas } from '@react-three/fiber';
import { Grid, OrbitControls } from '@react-three/drei';
import { Suspense } from 'react';

/** Пустая сцена: свет, камера, плита-заглушка под доску. Доска и фигуры — CHE-10. */
export function Scene() {
  return (
    <Canvas camera={{ position: [0, 8, 8], fov: 45 }} dpr={[1, 2]} data-testid="scene-canvas">
      <color attach="background" args={['#0d0f17']} />
      <ambientLight intensity={0.4} />
      <directionalLight position={[5, 10, 5]} intensity={1.2} />
      <Suspense fallback={null}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[8, 8]} />
          <meshStandardMaterial color="#4a4f63" />
        </mesh>
        <Grid args={[8, 8]} position={[0, 0.001, 0]} cellSize={1} cellColor="#c9a54a" sectionSize={8} sectionColor="#c9a54a" fadeDistance={30} />
      </Suspense>
      <OrbitControls makeDefault enablePan={false} maxPolarAngle={Math.PI / 2.2} />
    </Canvas>
  );
}
