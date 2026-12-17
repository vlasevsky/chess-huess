import { createEngine, type Engine } from '@chess/chess-core';

let engine: Engine | null = null;

/** Движок для режима «Против ИИ»: один на вкладку, воркер стартует при первом ходе ИИ. */
export function aiEngine(): Engine {
  engine ??= createEngine();
  return engine;
}

/** Остановить воркер (уход с экрана или «Повторить» после сбоя). */
export function disposeAiEngine() {
  engine?.dispose();
  engine = null;
}
