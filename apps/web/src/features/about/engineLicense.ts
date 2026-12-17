// Сведения о Stockfish для экрана «О проекте» (CHE-47, GPLv3: см. docs/stack.md).
// Версии должны совпадать с npm-пакетом `stockfish` из package.json — это проверяет тест.

/** Версия npm-пакета `stockfish` (сборка stockfish.js), которую копирует `pnpm engine`. */
export const STOCKFISH_JS_VERSION = '19.0.2';
/** Версия самого движка Stockfish внутри этой сборки. */
export const STOCKFISH_VERSION = '19';

export const ENGINE_LICENSE = {
  /** Текст лицензии, который мы раздаём рядом с движком (`public/engine/`). */
  copying: '/engine/COPYING.txt',
  /** Исходники движка на теге версии. */
  stockfishSource: `https://github.com/official-stockfish/Stockfish/tree/sf_${STOCKFISH_VERSION}`,
  /** Исходники браузерной сборки (WASM) на теге версии npm-пакета. */
  stockfishJsSource: `https://github.com/nmrugg/stockfish.js/tree/v${STOCKFISH_JS_VERSION}`,
} as const;
