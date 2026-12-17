import { afterEach, describe, expect, it, vi } from 'vitest';
import { hasWebGL } from './webgl';

afterEach(() => vi.restoreAllMocks());

describe('hasWebGL', () => {
  it('false, если браузер не даёт ни webgl2, ни webgl', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    expect(hasWebGL()).toBe(false);
  });

  it('true, если контекст есть, и сразу его отпускает', () => {
    const loseContext = vi.fn();
    const gl = { getExtension: () => ({ loseContext }) };
    const spy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation(((id: string) => (id === 'webgl' ? gl : null)) as never);
    expect(hasWebGL()).toBe(true);
    expect(spy).toHaveBeenCalledWith('webgl2');
    expect(loseContext).toHaveBeenCalled();
  });

  it('false, если getContext бросает', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(hasWebGL()).toBe(false);
  });
});
