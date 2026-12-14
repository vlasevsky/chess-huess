/**
 * Текстуры доски, нарисованные в canvas: рамка с рунами и координатами,
 * круг рун для шаха. Руны — оригинальные: случайные штрихи из фиксированного seed.
 */
import * as THREE from 'three';

function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/** Одна руна: 2–4 штриха по узлам сетки 3×4 — читается как «знак», но ничего не значит. */
function drawRune(ctx: CanvasRenderingContext2D, cx: number, cy: number, h: number, rand: () => number) {
  const w = h * 0.55;
  const node = () => [cx + (Math.floor(rand() * 3) / 2 - 0.5) * w, cy + (Math.floor(rand() * 4) / 3 - 0.5) * h] as const;
  ctx.beginPath();
  // Ствол руны.
  ctx.moveTo(cx, cy - h / 2);
  ctx.lineTo(cx, cy + h / 2);
  const strokes = 2 + Math.floor(rand() * 3);
  for (let i = 0; i < strokes; i++) {
    const [x1, y1] = node();
    const [x2, y2] = node();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
  }
  ctx.stroke();
}

function canvas(size: number) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  return ctx ? { c, ctx } : null;
}

function toTexture(c: HTMLCanvasElement) {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Рамка доски: квадрат `outer` единиц с прозрачным центром `inner` единиц.
 * Внутренний пояс — координаты a–h / 1–8, внешний — бегущая лента рун.
 */
export function borderTexture(outer: number, inner: number): THREE.CanvasTexture | null {
  const size = 2048;
  const k = canvas(size);
  if (!k) return null;
  const { c, ctx } = k;
  const px = size / outer;
  const band = ((outer - inner) / 2) * px;
  const rand = rng(7);

  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Две тонкие линии-рамки.
  ctx.lineWidth = 3;
  for (const inset of [band * 0.12, band * 0.88]) {
    ctx.strokeRect(inset, inset, size - inset * 2, size - inset * 2);
  }

  // Координаты: снизу и сверху буквы, слева и справа цифры.
  ctx.font = `600 ${Math.round(band * 0.34)}px Georgia, 'Times New Roman', serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const mid = band * 0.68;
  for (let i = 0; i < 8; i++) {
    const along = band + (i + 0.5) * px;
    const file = 'abcdefgh'.charAt(i);
    const rank = String(8 - i);
    ctx.fillText(file, along, size - mid);
    ctx.save();
    ctx.translate(along, mid);
    ctx.rotate(Math.PI);
    ctx.fillText(file, 0, 0);
    ctx.restore();
    ctx.fillText(rank, mid, along);
    ctx.save();
    ctx.translate(size - mid, along);
    ctx.rotate(Math.PI);
    ctx.fillText(rank, 0, 0);
    ctx.restore();
  }

  // Лента рун во внешнем поясе.
  ctx.lineWidth = 4;
  const runeH = band * 0.2;
  const outerMid = band * 0.3;
  const step = runeH * 1.25;
  for (let side = 0; side < 4; side++) {
    ctx.save();
    ctx.translate(size / 2, size / 2);
    ctx.rotate((side * Math.PI) / 2);
    ctx.translate(-size / 2, -size / 2);
    for (let x = band; x < size - band; x += step) {
      drawRune(ctx, x + step / 2, size - outerMid, runeH, rand);
    }
    ctx.restore();
  }
  // Угловые круги-печати.
  const corners: Array<[number, number]> = [
    [band / 2, band / 2],
    [size - band / 2, band / 2],
    [band / 2, size - band / 2],
    [size - band / 2, size - band / 2],
  ];
  for (const [x, y] of corners) {
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x, y, band * 0.3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const r = band * 0.24;
      ctx[i === 0 ? 'moveTo' : 'lineTo'](x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.stroke();
  }

  return toTexture(c);
}

/** Фон: ночное небо зала — тёмно-синее свечение сверху, к низу уходит в черноту. */
export function skyTexture(): THREE.CanvasTexture | null {
  const k = canvas(512);
  if (!k) return null;
  const { c, ctx } = k;
  const g = ctx.createRadialGradient(256, 120, 10, 256, 200, 420);
  g.addColorStop(0, '#26305a');
  g.addColorStop(0.45, '#121630');
  g.addColorStop(1, '#07080f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  return toTexture(c);
}

let runeRing: THREE.CanvasTexture | null = null;

/** Круг рун (белым на прозрачном), тонируется материалом. */
export function runeRingTexture(): THREE.CanvasTexture | null {
  if (runeRing) return runeRing;
  const size = 512;
  const k = canvas(size);
  if (!k) return null;
  const { c, ctx } = k;
  const rand = rng(42);
  const cx = size / 2;
  ctx.strokeStyle = '#ffffff';
  ctx.lineCap = 'round';
  ctx.lineWidth = 5;
  for (const r of [0.47, 0.36]) {
    ctx.beginPath();
    ctx.arc(cx, cx, size * r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.lineWidth = 4;
  const count = 14;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * size * 0.415, cx + Math.sin(a) * size * 0.415);
    ctx.rotate(a + Math.PI / 2);
    drawRune(ctx, 0, 0, size * 0.065, rand);
    ctx.restore();
  }
  runeRing = toTexture(c);
  return runeRing;
}
