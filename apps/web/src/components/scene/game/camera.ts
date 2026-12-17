/**
 * Камера сцены (3D* §2): фиксированный наклон, без свободного вращения, за чёрных разворот на 180°.
 * Чистые функции без three.js — покрыты тестами; `CameraRig` в Scene только плавно ведёт к цели.
 */
import type { PieceColor } from './boardState';

export type CameraPreset = 'player' | 'top';

/** Поле зрения по вертикали, градусы. */
export const FOV = 40;

/** Положение камеры в сферических координатах вокруг точки на доске. */
export interface CameraView {
  /** Угол наклона от горизонтали, радианы. */
  elevation: number;
  /** Поворот вокруг вертикали: 0 — камера со стороны белых (+Z), π — со стороны чёрных. */
  azimuth: number;
  distance: number;
  /** Точка, куда смотрит камера (мировые X/Y/Z). */
  target: [number, number, number];
}

const deg = (d: number) => (d * Math.PI) / 180;

interface PresetSpec {
  elevation: number;
  distance: number;
  /** Сдвиг точки взгляда к игроку: доска визуально чуть выше центра кадра. */
  lean: number;
}

/** Ориентир 3D* §2: 55°–70° от горизонтали. */
const PLAYER: PresetSpec = { elevation: deg(58), distance: 12, lean: 0.5 };
/** Узкий (портретный) экран: круче сверху, доска занимает больше высоты. */
const PORTRAIT: PresetSpec = { elevation: deg(68), distance: 12, lean: 0.5 };
/** «Сверху» — отдельный пресет-кнопка; почти отвесно, но с наклоном, чтобы у кадра был «верх». */
const TOP: PresetSpec = { elevation: deg(84), distance: 14, lean: 0.9 };

/** Полуразмер каменной плиты с цоколем (Board: OUTER + 0.5): рамка должна влезть целиком. */
const FRAME_HALF = 5.1;
/** Высота верхушек фигур дальнего ряда: короли и ферзи не должны срезаться верхним краем. */
const PIECE_TOP = 1.3;
/** Запас от края кадра (доля половины кадра). */
const MARGIN = 0.97;

/** Точки, которые обязаны попасть в кадр: углы рамки и верхушки дальних фигур с обеих сторон. */
const FIT_POINTS: [number, number, number][] = [
  [-FRAME_HALF, 0, -FRAME_HALF],
  [FRAME_HALF, 0, -FRAME_HALF],
  [-FRAME_HALF, 0, FRAME_HALF],
  [FRAME_HALF, 0, FRAME_HALF],
  [-4, PIECE_TOP, -3.5],
  [4, PIECE_TOP, -3.5],
  [-4, PIECE_TOP, 3.5],
  [4, PIECE_TOP, 3.5],
];

/** Все точки внутри кадра (перспективная проекция с вертикальным полем зрения FOV). */
function fits(view: CameraView, aspect: number): boolean {
  const [px, py, pz] = cameraPosition(view);
  const [tx, ty, tz] = view.target;
  // Базис камеры: вперёд f, вправо r = f × up, вверх u = r × f.
  let [fx, fy, fz] = [tx - px, ty - py, tz - pz];
  const fl = Math.hypot(fx, fy, fz);
  [fx, fy, fz] = [fx / fl, fy / fl, fz / fl];
  let [rx, rz] = [-fz, fx];
  const rl = Math.hypot(rx, rz);
  [rx, rz] = [rx / rl, rz / rl];
  const [ux, uy, uz] = [-rz * fy, rz * fx - rx * fz, rx * fy];
  const halfV = Math.tan(deg(FOV / 2));
  const halfH = halfV * aspect;
  return FIT_POINTS.every(([x, y, z]) => {
    const [vx, vy, vz] = [x - px, y - py, z - pz];
    const depth = vx * fx + vy * fy + vz * fz;
    if (depth <= 0) return false;
    const sx = (vx * rx + vz * rz) / (depth * halfH);
    const sy = (vx * ux + vy * uy + vz * uz) / (depth * halfV);
    return Math.abs(sx) <= MARGIN && Math.abs(sy) <= MARGIN;
  });
}

/**
 * Куда смотреть камере. `aspect` — ширина/высота канваса.
 * Камера только отъезжает от пресета (никогда не приближается), чтобы доска с рамкой влезла в кадр.
 */
export function cameraView(preset: CameraPreset, orientation: PieceColor, aspect: number): CameraView {
  const spec = preset === 'top' ? TOP : aspect < 0.9 ? PORTRAIT : PLAYER;
  const flip = orientation === 'b' ? -1 : 1;
  const view: CameraView = {
    elevation: spec.elevation,
    azimuth: orientation === 'b' ? Math.PI : 0,
    distance: spec.distance,
    target: [0, 0, spec.lean * flip],
  };
  // Доска симметрична, поэтому проверяем всегда со стороны белых; шаг 0.25 — незаметен глазу.
  const probe = { ...view, azimuth: 0, target: [0, 0, spec.lean] as [number, number, number] };
  for (let i = 0; i < 200 && !fits(probe, aspect); i++) probe.distance += 0.25;
  view.distance = probe.distance;
  return view;
}

/** Позиция камеры для вида. */
export function cameraPosition(view: CameraView): [number, number, number] {
  const { elevation, azimuth, distance, target } = view;
  const flat = Math.cos(elevation) * distance;
  return [target[0] + Math.sin(azimuth) * flat, target[1] + Math.sin(elevation) * distance, target[2] + Math.cos(azimuth) * flat];
}
