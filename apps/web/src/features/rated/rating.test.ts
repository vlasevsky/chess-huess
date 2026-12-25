import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { SearchWindow } from '@chess/contract';
import { describe, expect, it } from 'vitest';
import { searchRange, usableWindow, windowAfter } from './rating';

interface Rule { name: string; window: SearchWindow; cases: [waitedMs: number, window: number][] }
const { rules } = JSON.parse(readFileSync(resolve(process.cwd(), '../../fixtures/search-window.json'), 'utf8')) as { rules: Rule[] };
const RULE: SearchWindow = { start: 100, step: 25, everyMs: 5_000, max: 300 };

describe('диапазон поиска', () => {
  it.each(rules)('окно как в подборе на сервере: $name', ({ window, cases }) => {
    expect(cases.map(([ms]) => [ms, windowAfter(window, ms)])).toEqual(cases);
  });

  it('границы округлены до десятков и не ниже нуля', () => {
    expect(searchRange(1046, 4_999, RULE)).toBe('950–1150');
    expect(searchRange(1046, 5_000, RULE)).toBe('920–1170');
    expect(searchRange(1046, 600_000, RULE)).toBe('750–1350');
    expect(searchRange(150, 600_000, RULE)).toBe('0–450');
    expect(searchRange(1200, 1_500, { start: 50, step: 40, everyMs: 1_500, max: 120 })).toBe('1110–1290');
  });

  it('правила нет или оно неполное — диапазон не считаем', () => {
    expect(usableWindow(RULE)).toEqual(RULE);
    expect(usableWindow({ ...RULE, step: 0 })).not.toBeNull();
    expect(usableWindow(undefined)).toBeNull();
    expect(usableWindow(null as unknown as undefined)).toBeNull();
    expect(usableWindow({ start: 100, step: 25, max: 300 } as SearchWindow)).toBeNull();
    expect(usableWindow({ ...RULE, everyMs: 0 })).toBeNull();
  });
});
