// Контраст значка и слова на бейджах оценки хода (CHE-65, docs/design/review.md).
// Бейдж «Проверки хода» над клеткой (.rate-badge) и кружок оценки в разборе и на карточке
// итогов (.rmark) красятся в `--rate-*`; значок и слово берут `--rate-on-light` на светлых
// оценках (!!, ✓, ?) и `--rate-on-dark` на тёмных (!, ??). Тест читает tokens.css и globals.css,
// чтобы правка токена или селектора не вернула белый значок на бирюзе и янтаре (≈ 1.6:1).
import { MOVE_BADGE, MOVE_RATES, type MoveRate } from '@chess/chess-core';
import { MOVE_CLASSES } from '@chess/contract';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const tokens = readFileSync(path.resolve(__dirname, 'tokens.css'), 'utf8');
const globals = readFileSync(path.resolve(__dirname, '../app/globals.css'), 'utf8');

function token(name: string): string {
  const m = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})\\b`).exec(tokens);
  if (!m) throw new Error(`Нет токена ${name} в tokens.css`);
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

/** Правила CSS: селектор → тело. Комментарии и @-блоки не мешают: берём только плоские правила. */
function rules(css: string): { selector: string; body: string }[] {
  const out: { selector: string; body: string }[] = [];
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    out.push({ selector: m[1]!.trim(), body: m[2]! });
  }
  return out;
}

const COLOR = /(?:^|;|\s)color:\s*var\((--rate-on-(?:light|dark))\)/;

/**
 * Какой on-токен получает значок оценки `rate` у компонента `base` (`.rate-badge` или `.rmark`):
 * базовое правило компонента, затем переопределения по оценке (`.rate-badge.great`,
 * `.rmark[data-rate='great']`).
 */
function onTokenOf(base: '.rate-badge' | '.rmark', rate: MoveRate): string {
  const all = rules(globals);
  const baseRule = all.find((r) => r.selector === base && COLOR.test(r.body));
  if (!baseRule) throw new Error(`Нет цвета значка у ${base}`);
  let result = COLOR.exec(baseRule.body)![1]!;
  const own = base === '.rate-badge' ? `.rate-badge.${rate}` : `.rmark[data-rate='${rate}']`;
  for (const r of all) {
    const m = COLOR.exec(r.body);
    if (m && r.selector.split(',').some((s) => s.trim() === own)) result = m[1]!;
  }
  return result;
}

/** Светлые оценки — тёмный значок, тёмные — белый (docs/design/review.md, «Значок на бейдже»). */
const EXPECTED_ON: Record<MoveRate, '--rate-on-light' | '--rate-on-dark'> = {
  brilliant: '--rate-on-light',
  great: '--rate-on-dark',
  good: '--rate-on-light',
  mistake: '--rate-on-light',
  blunder: '--rate-on-dark',
};

describe('контраст бейджей оценки хода', () => {
  it('в EXPECTED_ON все оценки', () => {
    expect(Object.keys(EXPECTED_ON).sort()).toEqual([...MOVE_RATES].sort());
  });

  describe.each(['.rate-badge', '.rmark'] as const)('%s', (base) => {
    it.each([...MOVE_CLASSES])('%s: on-токен по светлоте фона и значок читается (≥ 3:1)', (cls) => {
      const rate = MOVE_BADGE[cls].rate;
      const on = onTokenOf(base, rate);
      expect(on).toBe(EXPECTED_ON[rate]);
      // Значок — графический знак: порог WCAG 1.4.11 для значков 3:1.
      expect(contrast(token(`--rate-${rate}`), token(on))).toBeGreaterThanOrEqual(3);
    });
  });

  it('на светлых оценках тёмный значок держит 4.5:1 (порог текста)', () => {
    for (const rate of MOVE_RATES.filter((r) => EXPECTED_ON[r] === '--rate-on-light')) {
      expect(contrast(token(`--rate-${rate}`), token('--rate-on-light'))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('белый значок на бирюзе и янтаре не вернулся (было ≈ 1.6:1)', () => {
    for (const rate of ['brilliant', 'mistake'] as const) {
      expect(contrast(token(`--rate-${rate}`), token('--rate-on-dark'))).toBeLessThan(3);
      expect(onTokenOf('.rate-badge', rate)).not.toBe('--rate-on-dark');
      expect(onTokenOf('.rmark', rate)).not.toBe('--rate-on-dark');
    }
  });
});
