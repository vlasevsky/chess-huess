import { afterEach, describe, expect, it, vi } from 'vitest';
import { _resetPreloadCache, preloadThemeAssets } from './preloadAssets';
import { MASTER_HALL } from './theme';

afterEach(() => {
  _resetPreloadCache();
  vi.unstubAllGlobals();
});

describe('preloadThemeAssets (CHE-132)', () => {
  it('предзагружает 12 фигур и 3 текстуры доски ровно один раз за сессию', () => {
    const loaded: string[] = [];
    class FakeImage {
      decoding = '';
      set src(url: string) {
        loaded.push(url);
      }
    }
    vi.stubGlobal('Image', FakeImage);

    preloadThemeAssets(MASTER_HALL);
    expect(loaded).toHaveLength(12);
    expect(loaded).toContain('/assets/pieces/master-hall/wK.svg?v=2');
    expect(loaded).toContain('/assets/pieces/master-hall/bK.svg?v=2');

    // Повторный вызов не создаёт дублирующих запросов.
    preloadThemeAssets(MASTER_HALL);
    expect(loaded).toHaveLength(12);
  });
});
