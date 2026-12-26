// Главная кнопка (CHE-246): цвета из `--btn-primary-*`, белый текст читается на обоих краях
// градиента и на наведении, полосок и капса на кнопках нет, стиль задан в одном месте.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(path.resolve(__dirname, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const tokens = read('tokens.css');
const css = read('../app/globals.css') + read('responsive.css');

function token(name: string): string {
  const m = new RegExp(`--btn-primary-${name}:\\s*(#[0-9a-f]{6});`).exec(tokens);
  if (!m) throw new Error(`Нет токена --btn-primary-${name}`);
  return m[1]!;
}

/** Относительная яркость по WCAG 2.x. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe('главная кнопка', () => {
  it.each([
    ['fg', 'hi'],
    ['fg', 'lo'],
    ['fg', 'hover-hi'],
    ['fg', 'hover-lo'],
    ['off-fg', 'off'],
  ])('контраст %s на %s не ниже 4,5:1', (text, bg) => {
    expect(contrast(token(text), token(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['hi', 'lo', 'hover-hi', 'hover-lo'])('красная кнопка (CHE-267): белый текст на %s не ниже 4,5:1', (bg) => {
    const danger = (name: string) => new RegExp(`--btn-danger-${name}:\\s*(#[0-9a-f]{6});`).exec(tokens)![1]!;
    expect(contrast(danger('fg'), danger(bg))).toBeGreaterThanOrEqual(4.5);
  });

  // Жёлтая «Купить» и «Забрать», красная «Сдаться», обводка фокуса (CHE-274).
  const any = (name: string) => new RegExp(`--${name}:\\s*(#[0-9a-f]{6});`).exec(tokens)![1]!;
  it.each(['shop-gold', 'shop-gold-lo', 'shop-gold-hover', 'shop-gold-hover-lo'])('жёлтая кнопка: текст на %s не ниже 4,5:1', (bg) => {
    expect(contrast(any('shop-gold-fg'), any(bg))).toBeGreaterThanOrEqual(4.5);
  });
  it('обводка фокуса видна на белом и на фоне страницы', () => {
    expect(contrast(any('btn-primary-focus'), any('surface'))).toBeGreaterThanOrEqual(3);
    expect(contrast(any('btn-primary-focus'), any('bg'))).toBeGreaterThanOrEqual(3);
  });
  it('у .btn есть все состояния, и каждое описано один раз', () => {
    for (const rule of ['.btn:hover {', '.btn:active {', ".btn:is(:disabled, [aria-disabled='true']):not([aria-busy='true']) {", ".btn[aria-busy='true'] {"]) expect(css.split(rule)).toHaveLength(2);
  });

  it('на наведении фон светлее', () => {
    expect(luminance(token('hover-hi'))).toBeGreaterThan(luminance(token('hi')));
    expect(luminance(token('hover-lo'))).toBeGreaterThan(luminance(token('lo')));
  });

  it('полосок нет, капс только у подписей', () => {
    expect(css).not.toContain('repeating-linear-gradient');
    const caps = [...css.matchAll(/([^{}]+)\{[^{}]*text-transform:\s*uppercase/g)].map((m) => m[1]!.trim());
    expect(caps).toEqual(['.label']);
  });

  it('цвет, шрифт и высота заданы один раз: остальные правила меняют только место в раскладке', () => {
    const own = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selector]) => /^(?!\.btn\.primary).*\.btn\.primary(:[a-z-]+(\([^)]*\))?)*$/s.test(selector!.trim()));
    expect(own.length).toBeGreaterThan(0);
    for (const [, selector, body] of own) expect(body, selector!.trim()).not.toMatch(/(^|[\s;])(background|color|font|font-size|min-height|border|box-shadow)\s*:/);
  });
});
