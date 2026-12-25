import { REACTION_IDS } from '@chess/contract';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSettings } from '@/features/settings/settingsStore';

/** Тоны: частоты и когда умолкают. */
let tones: { freqs: number[]; stop: number }[] = [];

class FakeAudioContext {
  currentTime = 0;
  state = 'running';
  destination = {};
  createGain() {
    return { gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn() };
  }
  createOscillator() {
    const tone = { freqs: [] as number[], stop: 0 };
    tones.push(tone);
    const push = (f: number) => void tone.freqs.push(f);
    return { type: '', frequency: { setValueAtTime: push, exponentialRampToValueAtTime: push }, connect: vi.fn(), start: vi.fn(), stop: (t: number) => void (tone.stop = t) };
  }
}
vi.stubGlobal('AudioContext', FakeAudioContext);
const { playEmoteSound } = await import('./sounds');

beforeEach(() => {
  tones = [];
  useSettings.getState().setSound(true);
});

describe('звуки эмоций (CHE-254)', () => {
  it('у каждой эмоции свой звук не длиннее 0,5 с', () => {
    const melodies = REACTION_IDS.map((id) => {
      tones = [];
      playEmoteSound(id);
      expect(tones.length).toBeGreaterThan(0);
      expect(Math.max(...tones.map((t) => t.stop))).toBeLessThanOrEqual(0.5);
      return JSON.stringify(tones);
    });
    expect(new Set(melodies).size).toBe(REACTION_IDS.length);
  });

  it('звук выключен — тишина', () => {
    useSettings.getState().setSound(false);
    REACTION_IDS.forEach(playEmoteSound);
    expect(tones).toEqual([]);
  });
});
