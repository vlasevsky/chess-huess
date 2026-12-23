import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { searchRange } from './rating';

describe('диапазон поиска', () => {
  it('±100, каждые 5 секунд шире на 25, не больше ±300', () => {
    expect(searchRange(1046, 0)).toBe('950–1150');
    expect(searchRange(1046, 4_999)).toBe('950–1150');
    expect(searchRange(1046, 5_000)).toBe('920–1170');
    expect(searchRange(1046, 40_000)).toBe('750–1350');
    expect(searchRange(1046, 600_000)).toBe('750–1350');
    expect(searchRange(150, 600_000)).toBe('0–450');
  });

  it('числа те же, что в настройках сервера', () => {
    const yml = readFileSync(resolve(process.cwd(), '../../server/src/main/resources/application.yml'), 'utf8');
    expect(yml).toContain('window: { start: 100, step: 25, every: 5s, max: 300 }');
  });
});
