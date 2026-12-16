// Точка входа для Node (тесты, скрипты): движок в отдельном процессе вместо Web Worker.
// Не импортируйте этот модуль из браузерного кода — он тянет node:child_process.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import { createEngine, type Engine, type EngineOptions, type EngineTransport } from './engine/engine';

const require = createRequire(import.meta.url);

/** Путь к lite single-threaded сборке Stockfish из npm-пакета `stockfish`. */
export function stockfishEnginePath(): string {
  const sf = require('stockfish') as { findEngine(type: string): string };
  return sf.findEngine('lite-single');
}

/** Канал к движку в дочернем процессе Node (stdin/stdout, UCI). */
export function createNodeTransport(enginePath: string = stockfishEnginePath()): EngineTransport {
  const child = spawn(process.execPath, [enginePath], { stdio: ['pipe', 'pipe', 'ignore'] });
  const lineListeners: ((line: string) => void)[] = [];
  const errorListeners: ((e: Error) => void)[] = [];
  let terminated = false;
  createInterface({ input: child.stdout }).on('line', (line) => {
    for (const l of lineListeners) l(line);
  });
  const emitError = (e: Error) => {
    for (const l of errorListeners) l(e);
  };
  child.on('error', emitError);
  child.on('exit', (code) => {
    if (!terminated) emitError(new Error(`Stockfish завершился с кодом ${String(code)}`));
  });
  child.stdin.on('error', () => undefined);
  return {
    post: (cmd) => {
      if (!terminated) child.stdin.write(cmd + '\n');
    },
    onLine: (l) => void lineListeners.push(l),
    onError: (l) => void errorListeners.push(l),
    terminate: () => {
      terminated = true;
      child.kill();
    },
  };
}

/** `createEngine()` для Node: Stockfish из npm-пакета в дочернем процессе. */
export function createNodeEngine(options: Omit<EngineOptions, 'transport' | 'workerUrl'> = {}): Engine {
  return createEngine({ ...options, transport: () => createNodeTransport() });
}

export * from './index';
