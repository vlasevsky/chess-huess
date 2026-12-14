'use client';

import { useGLTF } from '@react-three/drei';
import { useMemo } from 'react';
import type * as THREE from 'three';
import type { PieceColor, PieceKind } from '../game/boardState';
import { getPieceGeometry } from './geometry';
import { getPieceMaterials, SET_BY_COLOR, type PieceMaterials } from './materials';

/**
 * Откуда брать фигуры.
 *  - 'procedural' — строятся в коде (сейчас).
 *  - 'glb' — модели из `public/assets/pieces/<set>/<color>-<piece>.glb` (контракт §6),
 *    когда Design (CHE-9) их подготовит. Включается переменной
 *    `NEXT_PUBLIC_PIECE_SOURCE=glb` — без правок кода.
 */
export type PieceSource = 'procedural' | 'glb';
export const PIECE_SOURCE: PieceSource =
  process.env.NEXT_PUBLIC_PIECE_SOURCE === 'glb' ? 'glb' : 'procedural';

export function pieceAssetUrl(color: PieceColor, kind: PieceKind): string {
  return `/assets/pieces/${SET_BY_COLOR[color]}/${color}-${kind}.glb`;
}

export interface PieceModelProps {
  color: PieceColor;
  kind: PieceKind;
  /** Подменить материалы (например, полупрозрачные для рассыпающейся фигуры). */
  materials?: PieceMaterials;
}

export function PieceModel(props: PieceModelProps) {
  return PIECE_SOURCE === 'glb' ? <GlbPiece {...props} /> : <ProceduralPiece {...props} />;
}

function ProceduralPiece({ color, kind, materials }: PieceModelProps) {
  const geo = getPieceGeometry(kind);
  const mats = materials ?? getPieceMaterials(SET_BY_COLOR[color]);
  return (
    <group>
      <mesh geometry={geo.stone} material={mats.stone} castShadow receiveShadow />
      {geo.trim && <mesh geometry={geo.trim} material={mats.trim} castShadow />}
      {geo.glow && <mesh geometry={geo.glow} material={mats.glow} />}
    </group>
  );
}

function GlbPiece({ color, kind }: PieceModelProps) {
  const { scene } = useGLTF(pieceAssetUrl(color, kind));
  const clone = useMemo(() => {
    const c = scene.clone(true);
    c.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) mesh.castShadow = mesh.receiveShadow = true;
    });
    return c;
  }, [scene]);
  return <primitive object={clone} />;
}
