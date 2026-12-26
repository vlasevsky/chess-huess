// Токены темы ChessBerry (CHE-273): контраст текста ≥ 4.5:1, границ/фокуса ≥ 3:1,
// единая шкала шрифтов/отступов/радиусов и стабильная ширина цифр на часах.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(path.resolve(__dirname, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const tokens = read('tokens.css');
const globals = read('../app/globals.css');

function hex(name: string): string {
  const m = new RegExp(`--${name}:\\s*(#[0-9a-f]{6});`, 'i').exec(tokens);
  if (!m) throw new Error(`Нет hex-токена --${name}`);
  return m[1]!;
}

function luminance(color: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(color.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe('дизайн-токены ChessBerry (CHE-273)', () => {
  it.each([
    ['fg', 'surface'],
    ['fg', 'surface-2'],
    ['fg', 'bg'],
    ['fg-muted', 'surface'],
    ['fg-muted', 'surface-2'],
    ['fg-faint', 'surface'],
    ['fg-faint', 'surface-2'],
    ['accent-text', 'surface'],
    ['error-text', 'surface'],
    ['error-text', 'error-bg'],
    ['reward-text', 'reward-bg'],
    ['reward-text', 'reward-bg-lo'],
  ])('обычный текст --%s на --%s контрастен ≥ 4.5:1', (fg, bg) => {
    expect(contrast(hex(fg), hex(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ['border-strong', 'surface'],
    ['focus-ring', 'surface'],
    ['border-ui', 'surface'],
    ['error-border', 'surface'],
  ])('значимая граница/фокус --%s на --%s контрастна ≥ 3:1', (edge, bg) => {
    expect(contrast(hex(edge), hex(bg))).toBeGreaterThanOrEqual(3);
  });

  it('закреплены шкалы шрифтов, отступов, радиусов и tabular-nums для часов', () => {
    for (const v of ['--text-h1', '--text-h2', '--text-h3', '--text-body', '--text-sm', '--text-xs', '--space-1', '--space-2', '--space-3', '--space-4', '--radius-s', '--radius-m', '--radius-l', '--radius-pill']) {
      expect(tokens).toContain(`${v}:`);
    }
    expect(tokens).toContain('--num: lining-nums tabular-nums;');
    expect(globals).toMatch(/\.clock\s*\{[^}]*font-variant-numeric:\s*var\(--num\)/s);
  });
});
