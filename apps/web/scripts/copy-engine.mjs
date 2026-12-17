// Копирует Stockfish (lite, single-threaded) из npm-пакета `stockfish` в public/engine/.
// Движок — GPLv3, поэтому отдаётся отдельными статическими файлами и не попадает в бандл
// (см. docs/stack.md). Запускается перед `next dev` и `next build`.
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const pkgDir = dirname(require.resolve('stockfish/package.json'));
const { version } = require('stockfish/package.json');
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'engine');

const files = [
  ['bin/stockfish-19-lite-single.js', 'stockfish-19-lite-single.js'],
  ['bin/stockfish-19-lite-single.wasm', 'stockfish-19-lite-single.wasm'],
  ['Copying.txt', 'COPYING.txt'],
];

mkdirSync(out, { recursive: true });
for (const [from, to] of files) copyFileSync(join(pkgDir, from), join(out, to));
console.log(`stockfish ${version} (GPLv3) → public/engine/`);
