/**
 * Процедурные фигуры «магических шахмат»: тела-вращения (LatheGeometry)
 * + детали (зубцы, корона, голова коня). Всё строится в коде, без ассетов.
 *
 * Каждая фигура — три слоя с разными материалами:
 *  - stone — камень (мрамор / обсидиан),
 *  - trim  — металл (серебро / бронза),
 *  - glow  — светящиеся руны и камни (голубое / янтарное свечение).
 *
 * Фигура стоит в начале координат, ось Y вверх, ширина основания ≈ 0.64 клетки.
 * «Лицом» фигура смотрит по +X; поворот к сопернику делает сцена.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PieceKind } from '../game/boardState';

export interface PieceGeometry {
  stone: THREE.BufferGeometry;
  trim: THREE.BufferGeometry | null;
  glow: THREE.BufferGeometry | null;
  height: number;
}

type Profile = Array<[r: number, y: number]>;

const LATHE_SEGMENTS = 40;

/** Дуга окружности в координатах профиля (r, y). Углы в градусах. */
function arc(cr: number, cy: number, radius: number, from: number, to: number, steps = 8): Profile {
  const out: Profile = [];
  for (let i = 0; i <= steps; i++) {
    const a = THREE.MathUtils.degToRad(from + ((to - from) * i) / steps);
    out.push([Math.max(0, cr + radius * Math.cos(a)), cy + radius * Math.sin(a)]);
  }
  return out;
}

/** Общий постамент: широкая плита с фаской и двумя ступенями. */
function pedestal(top: number): Profile {
  return [
    [0, 0],
    [0.3, 0],
    ...arc(0.3, 0.025, 0.025, -90, 90, 4),
    [0.3, 0.06],
    [0.285, 0.07],
    ...arc(0.27, 0.09, 0.02, -90, 90, 4),
    [0.25, 0.115],
    [top, 0.14],
  ];
}

function lathe(profile: Profile, segments = LATHE_SEGMENTS): THREE.BufferGeometry {
  const pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
  return new THREE.LatheGeometry(pts, segments);
}

function ring(radius: number, y: number, tube: number, radial = 6, tubular = 40): THREE.BufferGeometry {
  const geo = new THREE.TorusGeometry(radius, tube, radial, tubular);
  geo.rotateX(Math.PI / 2);
  geo.translate(0, y, 0);
  return geo;
}

function gem(radius: number, y: number, stretch = 1.4): THREE.BufferGeometry {
  const geo = new THREE.OctahedronGeometry(radius, 0);
  geo.scale(1, stretch, 1);
  geo.translate(0, y, 0);
  return geo;
}

function orb(radius: number, y: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, 2);
  geo.translate(0, y, 0);
  return geo;
}

/** Повторить деталь по кругу. */
function around(make: () => THREE.BufferGeometry, count: number, offsetDeg = 0): THREE.BufferGeometry[] {
  return Array.from({ length: count }, (_, i) => {
    const g = make();
    g.rotateY(THREE.MathUtils.degToRad(offsetDeg) + (i / count) * Math.PI * 2);
    return g;
  });
}

/** Склеить детали одного слоя. Приводим к неиндексированному виду и общему набору атрибутов (position, normal, uv). */
function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p;
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    return g;
  });
  const merged = mergeGeometries(prepared, false);
  if (!merged) throw new Error('Не удалось собрать геометрию фигуры');
  return merged;
}

// ——— Фигуры ———————————————————————————————————————————————

function pawn(): PieceGeometry {
  const stone = lathe([
    ...pedestal(0.2),
    [0.15, 0.2],
    [0.12, 0.27],
    [0.11, 0.31],
    ...arc(0.15, 0.335, 0.025, -90, 90, 4),
    [0.12, 0.36],
    ...arc(0, 0.46, 0.125, -55, 90, 10),
  ]);
  return {
    stone,
    trim: merge([ring(0.172, 0.335, 0.014)]),
    glow: merge([ring(0.302, 0.03, 0.008, 4, 48)]),
    height: 0.585,
  };
}

function rook(): PieceGeometry {
  const body = lathe([
    ...pedestal(0.23),
    [0.2, 0.2],
    [0.18, 0.4],
    [0.18, 0.52],
    [0.235, 0.58],
    [0.24, 0.66],
    [0.17, 0.66],
    [0.17, 0.62],
    [0, 0.62],
  ]);
  // Зубцы башни.
  const merlons = around(() => {
    const g = new THREE.BoxGeometry(0.1, 0.09, 0.07);
    g.translate(0.205, 0.705, 0);
    return g;
  }, 6);
  // Узкие окна-бойницы со светом изнутри.
  const windows = around(() => {
    const g = new THREE.BoxGeometry(0.02, 0.09, 0.035);
    g.translate(0.18, 0.43, 0);
    return g;
  }, 4, 45);
  return {
    stone: merge([body, ...merlons]),
    trim: merge([ring(0.188, 0.53, 0.014), ring(0.235, 0.2, 0.012)]),
    glow: merge([ring(0.302, 0.03, 0.008, 4, 48), ...windows, orb(0.05, 0.66)]),
    height: 0.75,
  };
}

/** Голова скакуна: силуэт, выдавленный с фаской. Смотрит по +X. */
function knightHead(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.15, 0);
  s.lineTo(0.13, 0);
  s.quadraticCurveTo(0.1, 0.12, 0.14, 0.2); // грудь → горло
  s.quadraticCurveTo(0.22, 0.24, 0.29, 0.25); // нижняя челюсть
  s.quadraticCurveTo(0.33, 0.27, 0.32, 0.33); // морда
  s.quadraticCurveTo(0.27, 0.42, 0.17, 0.47); // лоб
  s.lineTo(0.13, 0.58); // ухо
  s.lineTo(0.07, 0.49);
  s.quadraticCurveTo(-0.04, 0.5, -0.1, 0.4); // затылок
  s.quadraticCurveTo(-0.18, 0.26, -0.15, 0); // спина шеи
  const depth = 0.17;
  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.03,
    bevelSegments: 3,
    curveSegments: 8,
  });
  geo.translate(-0.02, 0, -depth / 2);
  geo.computeVertexNormals();
  return geo;
}

function knight(): PieceGeometry {
  const base = lathe([...pedestal(0.21), [0.19, 0.2], [0.17, 0.25], [0, 0.25]]);
  const head = knightHead();
  head.translate(0, 0.22, 0);
  // Грива — гребень из металлических пластин вдоль шеи.
  const mane = [0, 1, 2, 3].map((i) => {
    const g = new THREE.BoxGeometry(0.06, 0.04, 0.07);
    g.rotateZ(-0.6 + i * 0.25);
    g.translate(-0.16 + i * 0.065, 0.42 + i * 0.075 - (i > 2 ? 0.06 : 0), 0);
    return g;
  });
  // Глаза светятся.
  const eyes = [-1, 1].map((side) => {
    const g = new THREE.SphereGeometry(0.022, 8, 6);
    g.translate(0.2, 0.62, side * 0.116);
    return g;
  });
  return {
    stone: merge([base, head]),
    trim: merge([ring(0.18, 0.235, 0.016), ...mane]),
    glow: merge([ring(0.302, 0.03, 0.008, 4, 48), ...eyes]),
    height: 0.82,
  };
}

function bishop(): PieceGeometry {
  const stone = lathe([
    ...pedestal(0.2),
    [0.15, 0.2],
    [0.11, 0.36],
    [0.1, 0.44],
    ...arc(0.16, 0.465, 0.025, -90, 90, 4),
    [0.12, 0.49],
    [0.13, 0.53],
    ...arc(0, 0.62, 0.145, -40, 25, 6),
    [0.1, 0.72],
    [0.05, 0.79],
    [0, 0.81],
  ]);
  // Косая металлическая лента вокруг митры.
  const sash = new THREE.TorusGeometry(0.128, 0.013, 6, 40);
  sash.rotateX(Math.PI / 2);
  sash.rotateZ(0.5);
  sash.translate(0, 0.645, 0);
  return {
    stone,
    trim: merge([ring(0.182, 0.465, 0.014), sash]),
    glow: merge([ring(0.302, 0.03, 0.008, 4, 48), gem(0.04, 0.86)]),
    height: 0.92,
  };
}

function queen(): PieceGeometry {
  const stone = lathe([
    ...pedestal(0.21),
    [0.16, 0.2],
    [0.1, 0.45],
    [0.09, 0.58],
    ...arc(0.15, 0.6, 0.025, -90, 90, 4),
    [0.11, 0.63],
    [0.13, 0.7],
    [0.19, 0.8],
    [0.19, 0.83],
    [0.15, 0.83],
    [0.15, 0.8],
    [0, 0.8],
  ]);
  const spikes = around(() => {
    const g = new THREE.ConeGeometry(0.025, 0.11, 6);
    g.translate(0.175, 0.88, 0);
    return g;
  }, 8);
  return {
    stone,
    trim: merge([ring(0.172, 0.6, 0.014), ring(0.19, 0.815, 0.016), ...spikes]),
    glow: merge([ring(0.302, 0.03, 0.008, 4, 48), orb(0.075, 0.88)]),
    height: 0.98,
  };
}

function king(): PieceGeometry {
  const stone = lathe([
    ...pedestal(0.22),
    [0.17, 0.2],
    [0.11, 0.48],
    [0.1, 0.62],
    ...arc(0.16, 0.645, 0.028, -90, 90, 4),
    [0.12, 0.675],
    [0.14, 0.75],
    [0.17, 0.84],
    [0.17, 0.88],
    [0.12, 0.92],
    [0.06, 0.94],
    [0, 0.945],
  ]);
  // Корона из четырёх стрельчатых пластин.
  const crown = around(() => {
    const g = new THREE.ConeGeometry(0.045, 0.14, 4);
    g.scale(1, 1, 0.45);
    g.translate(0.15, 0.93, 0);
    return g;
  }, 4, 45);
  const finial = new THREE.CylinderGeometry(0.018, 0.028, 0.1, 8);
  finial.translate(0, 0.99, 0);
  return {
    stone,
    trim: merge([ring(0.182, 0.645, 0.016), ring(0.172, 0.86, 0.018), ...crown, finial]),
    glow: merge([ring(0.302, 0.03, 0.008, 4, 48), gem(0.055, 1.1, 1.6)]),
    height: 1.2,
  };
}

const BUILDERS: Record<PieceKind, () => PieceGeometry> = {
  p: pawn,
  r: rook,
  n: knight,
  b: bishop,
  q: queen,
  k: king,
};

const cache = new Map<PieceKind, PieceGeometry>();

/** Геометрия общая для всех фигур одного типа — строим один раз. */
export function getPieceGeometry(kind: PieceKind): PieceGeometry {
  let geo = cache.get(kind);
  if (!geo) {
    geo = BUILDERS[kind]();
    cache.set(kind, geo);
  }
  return geo;
}

export function triangleCount(geo: PieceGeometry): number {
  return [geo.stone, geo.trim, geo.glow].reduce((sum, g) => {
    if (!g) return sum;
    return sum + (g.index ? g.index.count : (g.getAttribute('position')?.count ?? 0)) / 3;
  }, 0);
}
