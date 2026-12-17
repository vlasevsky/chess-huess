import { afterEach, describe, expect, it, vi } from 'vitest';
import { ACTIVITY_THROTTLE_MS, trackActivity } from './socket';

vi.mock('./api', () => ({ freshAccessToken: vi.fn(), wsUrl: () => 'ws://x/ws' }));

function setVisibility(v: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v });
  document.dispatchEvent(new Event('visibilitychange'));
}

afterEach(() => setVisibility('visible'));

describe('сигналы активности', () => {
  it('active: true не чаще раза в 15 с, скрытие — сразу false, возврат — сразу true', () => {
    let t = 0;
    const send = vi.fn();
    const tracker = trackActivity(send, () => t);

    window.dispatchEvent(new Event('pointermove'));
    expect(send).not.toHaveBeenCalled(); // подписка только что была — уже активность

    t = ACTIVITY_THROTTLE_MS;
    window.dispatchEvent(new Event('keydown'));
    window.dispatchEvent(new Event('pointermove'));
    expect(send.mock.calls).toEqual([[true]]);

    t += 1000;
    setVisibility('hidden');
    setVisibility('hidden');
    expect(send.mock.calls).toEqual([[true], [false]]);
    t += 1000;
    setVisibility('visible');
    expect(send.mock.calls).toEqual([[true], [false], [true]]);

    t = 10 * ACTIVITY_THROTTLE_MS;
    tracker.reset();
    window.dispatchEvent(new Event('pointerdown'));
    expect(send).toHaveBeenCalledTimes(3);

    tracker.stop();
    t += 2 * ACTIVITY_THROTTLE_MS;
    window.dispatchEvent(new Event('keydown'));
    expect(send).toHaveBeenCalledTimes(3);
  });
});
