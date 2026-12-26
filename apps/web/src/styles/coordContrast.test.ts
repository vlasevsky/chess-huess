// Контраст координат a–h и 1–8 внутри клеток (CHE-259, docs/design/theme-master-hall.md).
// Тест читает tokens.css и globals.css: правка цвета клетки, подсветки или буквы, а также новый
// скин доски без своего цвета букв не вернут белое на бирюзовом (было 1.98:1).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BOARD_SKINS } from '@/features/inventory/inventoryStore';

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const tokens = strip(readFileSync(path.resolve(__dirname, 'tokens.css'), 'utf8'));
const globals = strip(readFileSync(path.resolve(__dirname, '../app/globals.css'), 'utf8'));

type Rgb = [number, number, number];

const hex = (s: string): Rgb => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)) as Rgb;

function find(css: string, re: RegExp): string {
  const m = re.exec(css);
  if (!m) throw new Error(`Не найдено: ${re}`);
  return m[1]!;
}
const colorToken = (name: string) => hex(find(tokens, new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})\\b`)));

/** Полупрозрачная подсветка `--sq-*` поверх клетки. */
function over(square: Rgb, name: string): Rgb {
  const [r, g, b, a] = find(tokens, new RegExp(`${name}:\\s*rgba\\(([^)]+)\\)`)).split(',').map(Number);
  return square.map((v, i) => v * (1 - a!) + [r!, g!, b!][i]! * a!) as Rgb;
}

/** Относительная яркость по WCAG 2.x. */
function luminance(c: Rgb): number {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const AA = 4.5;

describe('контраст координат на доске', () => {
  describe.each(['light', 'dark'] as const)('базовая доска, клетка %s', (tone) => {
    // Клетку красит последнее правило в globals.css, оно же видно в браузере.
    const square = hex([...globals.matchAll(new RegExp(`^\\.cb-sq\\.${tone} \\{ background-color: (#\\w{6})`, 'gm'))].at(-1)![1]!);
    const text = colorToken(`--color-coord-on-${tone}`);

    it('буква читается на чистой клетке', () => expect(contrast(text, square)).toBeGreaterThanOrEqual(AA));

    it.each(['--sq-last', '--sq-selected', '--sq-premove', '--color-move-last'])('и под подсветкой %s', (name) => {
      expect(contrast(text, over(square, name))).toBeGreaterThanOrEqual(AA);
    });
  });

  // Клетка короля под шахом и матом (CHE-284) непрозрачна и одинакова на всех досках.
  it.each(['--sq-check', '--sq-mate', '--sq-check-selected'])('буква и контур читаются на клетке короля %s', (name) => {
    expect(contrast(colorToken('--color-coord-on-light'), colorToken(name))).toBeGreaterThanOrEqual(AA);
    expect(contrast(colorToken('--sq-check-ring'), colorToken('--sq-alert-line'))).toBeGreaterThanOrEqual(3);
  });

  it('цвет букв берётся только из токенов и цвета скина', () => {
    const colors = [...globals.matchAll(/([^{}]*\.cb-c-(?:rank|file)[^{}]*)\{([^{}]*)\}/g)].flatMap((m) => [...m[2]!.matchAll(/(?:^|[;\s])color:\s*([^;]+);/g)].map((c) => c[1]!.trim()));
    expect(colors).toEqual(['var(--color-coord-on-light)', 'var(--color-coord-on-dark)', 'var(--color-coord-on-light)', 'var(--skin-coord-dark)']);
  });

  // У купленных досок буква стоит на плашке цвета клетки, подсветка ложится под плашку.
  it.each(BOARD_SKINS.map((s) => s.id).filter((id) => id !== 'cyan'))('доска «%s»: буквы читаются на плашках обеих клеток', (id) => {
    const rule = find(globals, new RegExp(`:root\\[data-board-skin='${id}'\\] \\{([^}]*)\\}`));
    const own = (name: string) => hex(find(rule, new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})\\b`)));
    expect(contrast(colorToken('--color-coord-on-light'), own('--skin-sq-light'))).toBeGreaterThanOrEqual(AA);
    expect(contrast(own('--skin-coord-dark'), own('--skin-sq-dark'))).toBeGreaterThanOrEqual(AA);
  });
});
