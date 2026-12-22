import type { ReactNode } from 'react';
import faces from './artFaces.json';
import type { PieceColor, PieceKind } from './game/boardState';
import type { PieceAnimState } from './MonsterPiece';

/**
 * Лицо фигуры купленного набора (CHE-173). В покое видно лицо, нарисованное художником.
 * На эмоции заплатка `face/*.png` закрывает его цветом тела, а поверх рисуется вектор.
 * Координаты — `artFaces.json`, в сотых долях клетки, как viewBox фигуры.
 */
interface Face {
  eyes: number[][];
  r: number;
  /** Центр рта и половина ширины. Нет — рот остаётся из арта (морда коня, иллюминатор ракеты). */
  mouth?: number[];
}

type ArtSet = keyof typeof faces;
const FACES: Record<ArtSet, Record<string, Face>> = faces;

const INK: Record<ArtSet, Record<PieceColor, string>> = {
  dragons: { w: '#2B1A10', b: '#10231A' },
  workers: { w: '#1D2947', b: '#0F1730' },
  aliens: { w: '#1F1A5A', b: '#10224A' },
  album: { w: '#2A2A49', b: '#232342' },
};

/** Лицо, которому нечего закрывать: очки работяг, конус, иллюминатор ракеты. */
const NO_PATCH = new Set(['workersN', 'workersB', 'aliensR']);

export function facePatchUrl(set: string, color: PieceColor, kind: PieceKind): string | null {
  const k = kind.toUpperCase();
  if (!(set in faces) || NO_PATCH.has(`${set}${k}`)) return null;
  return `/assets/skins/pieces/${set}/face/${color}${k}.png?v=1`;
}

export function ArtFace({ set, color, kind, state }: { set: string; color: PieceColor; kind: PieceKind; state: PieceAnimState }) {
  if (state === 'idle' || !(set in faces)) return null;
  const k = kind.toUpperCase();
  // Своя запись у цвета — только если лица у сторон разные (чёрный слон «Пришельцев» — циклоп).
  const face = FACES[set as ArtSet][`${color}${k}`] ?? FACES[set as ArtSet][k];
  if (!face) return null;
  const ink = INK[set as ArtSet][color];
  const patch = facePatchUrl(set, color, kind);
  const mid = face.eyes.reduce((sum, e) => sum + e[0]!, 0) / face.eyes.length;
  return (
    <g className="mp-face" data-emotion={state} stroke={ink} strokeLinecap="round" strokeLinejoin="round">
      {patch && <image href={patch} x="0" y="0" width="100" height="100" />}
      {face.eyes.map(([x, y], i) => (
        <Eye key={i} x={x!} y={y!} r={face.r} side={face.eyes.length === 1 ? 0 : x! < mid ? -1 : 1} state={state} ink={ink} />
      ))}
      {face.mouth && <Mouth x={face.mouth[0]!} y={face.mouth[1]!} w={face.mouth[2]!} state={state} ink={ink} />}
    </g>
  );
}

/** `side`: -1 левый глаз, 1 правый, 0 единственный (морда в профиль, циклоп). */
function Eye({ x, y, r, side, state, ink }: { x: number; y: number; r: number; side: -1 | 0 | 1; state: PieceAnimState; ink: string }) {
  const line = Math.max(1.5, r * 0.3);
  if (state === 'mate') {
    const d = r * 0.68;
    return <path d={`M${x - d},${y - d} L${x + d},${y + d} M${x + d},${y - d} L${x - d},${y + d}`} fill="none" strokeWidth={line * 1.35} />;
  }
  if (state === 'excited') return <path d={star(x, y, r * 1.2)} fill="#FFD43B" strokeWidth={line * 0.8} />;
  // Победа: один глаз подмигивает, единственный глаз — довольная дуга.
  if (state === 'triumph' && side !== -1) {
    return <path d={`M${x - r * 0.9},${y + r * 0.3} Q${x},${y - r} ${x + r * 0.9},${y + r * 0.3}`} fill="none" strokeWidth={line * 1.35} />;
  }
  const panic = state === 'check' || state === 'vanishing';
  const fear = panic || state === 'threatened';
  const keen = state === 'selected';
  const rad = panic ? r * 1.1 : r;
  const pupil = rad * (panic ? 0.27 : fear ? 0.36 : keen ? 0.6 : 0.5);
  // Предвкушение: взгляд вверх, к цели хода.
  const py = y + (keen ? -rad * 0.2 : fear ? rad * 0.12 : 0);
  const by = y - rad * 1.42;
  // Испуганные брови подняты к переносице, у предвкушения — дугой.
  const brow: ReactNode = fear ? (
    <path d={side === 0 ? `M${x - rad * 0.8},${by + rad * 0.35} L${x + rad * 0.8},${by - rad * 0.2}` : `M${x + side * rad},${by + rad * 0.45} L${x - side * rad * 0.7},${by - rad * 0.2}`} fill="none" strokeWidth={line} />
  ) : keen ? (
    <path d={`M${x - rad * 0.8},${by + rad * 0.1} Q${x},${by - rad * 0.55} ${x + rad * 0.8},${by + rad * 0.1}`} fill="none" strokeWidth={line} />
  ) : null;
  return (
    <>
      <circle cx={x} cy={y} r={rad - line / 2} fill="#FFFFFF" strokeWidth={line} />
      <circle cx={x} cy={py} r={pupil} fill={ink} stroke="none" />
      <circle cx={x + pupil * 0.35} cy={py - pupil * 0.4} r={pupil * 0.36} fill="#FFFFFF" stroke="none" />
      {brow}
    </>
  );
}

function Mouth({ x, y, w, state, ink }: { x: number; y: number; w: number; state: PieceAnimState; ink: string }) {
  if (state === 'check' || state === 'vanishing') {
    return <ellipse cx={x} cy={y + 0.6} rx={w * 0.45} ry={Math.min(w * 0.52, 5)} fill={ink} strokeWidth="1" />;
  }
  if (state === 'threatened') {
    const q = (w * 0.8) / 2;
    return <path d={`M${x - q * 2},${y + 1} q${q / 2},-3 ${q},0 t${q},0 t${q},0 t${q},0`} fill="none" strokeWidth="2" />;
  }
  if (state === 'mate') return <path d={`M${x - w * 0.6},${y + 1.6} Q${x},${y - 3} ${x + w * 0.6},${y + 1.6}`} fill="none" strokeWidth="2.2" />;
  // Радость и предвкушение: открытая улыбка с зубами.
  const top = y - w * 0.22;
  const depth = w * 0.95;
  return (
    <>
      <path d={`M${x - w * 0.8},${top} Q${x},${top + w * 0.16} ${x + w * 0.8},${top} Q${x + w * 0.55},${top + depth} ${x},${top + depth} Q${x - w * 0.55},${top + depth} ${x - w * 0.8},${top} Z`} fill="#E4566B" strokeWidth="2" />
      <path d={`M${x - w * 0.62},${top + w * 0.1} Q${x},${top + w * 0.24} ${x + w * 0.62},${top + w * 0.1} L${x + w * 0.52},${top + w * 0.36} Q${x},${top + w * 0.48} ${x - w * 0.52},${top + w * 0.36} Z`} fill="#FFFFFF" stroke="none" />
    </>
  );
}

function star(x: number, y: number, r: number): string {
  const p = Array.from({ length: 10 }, (_, i) => {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const d = i % 2 ? r * 0.48 : r;
    return `${(x + Math.cos(a) * d).toFixed(2)},${(y + Math.sin(a) * d).toFixed(2)}`;
  });
  return `M${p.join(' L')} Z`;
}
