import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Тесты движка гоняют Stockfish в отдельном процессе и отнимают CPU у perft в rules.test.ts.
    fileParallelism: false,
  },
});
