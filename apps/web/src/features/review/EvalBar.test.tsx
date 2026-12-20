import { describe, expect, it } from 'vitest';
import { formatEvalLabel } from './EvalBar';

describe('formatEvalLabel (CHE-99)', () => {
  it('форматирует cp и mate со знаком минус (U+2212)', () => {
    expect(formatEvalLabel({ type: 'cp', value: 140 })).toBe('+1.4');
    expect(formatEvalLabel({ type: 'cp', value: -60 })).toBe('−0.6');
    expect(formatEvalLabel({ type: 'cp', value: 2 })).toBe('0.0');
    expect(formatEvalLabel({ type: 'mate', value: 3 })).toBe('M3');
    expect(formatEvalLabel({ type: 'mate', value: -2 })).toBe('−M2');
    expect(formatEvalLabel({ type: 'mate', value: 0 })).toBe('М');
  });
});
