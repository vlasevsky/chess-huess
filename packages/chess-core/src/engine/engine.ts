// Движок (docs/contract.md §5): Stockfish WASM, который в браузере крутится в Web Worker.
// Файл движка не входит в бандл (GPLv3, см. docs/stack.md): веб отдаёт его из public/engine.
import type { AiLevel, Eval, FEN, UCI } from '@chess/contract';
import { createGame } from '../rules';
import { AI_LEVEL_PARAMS } from './levels';
import { parseBestMove, parseInfo, toWhitePov, type UciInfo } from './uci';

/** Путь, по которому веб отдаёт движок (`apps/web/public/engine/`). Рядом лежит `.wasm`. */
export const DEFAULT_ENGINE_URL = '/engine/stockfish-19-lite-single.js';

/** Строка `engine` для `Analysis` из контракта. */
export const ENGINE_NAME = 'stockfish-19-lite-wasm';

/**
 * Фиксированная конфигурация движка (контракт §5, «Детерминизм разбора»): один поток и
 * один размер хеша в любом браузере, чтобы одинаковые позиции и глубина давали одинаковую оценку.
 */
export const ENGINE_THREADS = 1;
export const ENGINE_HASH_MB = 16;

/** Канал к UCI-движку: команды в одну сторону, строки вывода — в другую. */
export interface EngineTransport {
  post(command: string): void;
  onLine(listener: (line: string) => void): void;
  onError(listener: (error: Error) => void): void;
  terminate(): void;
}

export interface EngineOptions {
  /** Канал или фабрика канала. По умолчанию — Web Worker с `workerUrl`. Создаётся при первом запросе. */
  transport?: EngineTransport | (() => EngineTransport);
  /** URL скрипта движка для Web Worker. По умолчанию `DEFAULT_ENGINE_URL`. */
  workerUrl?: string;
  /** Источник случайности для «зевков» младших уровней (по умолчанию Math.random). */
  random?: () => number;
}

export interface EvaluateOptions {
  /** Глубина расчёта, полуходы. */
  depth: number;
  /** Сколько лучших линий вернуть (MultiPV), по умолчанию 1. */
  multiPv?: number;
  /** Отмена: промис отклоняется с `signal.reason` (AbortError). Расширение контракта. */
  signal?: AbortSignal;
  /**
   * Перед этой позицией сбросить движок (`ucinewgame`, чистый хеш). `analyzeGame` ставит его
   * на первую позицию партии — так разбор не зависит от того, что движок считал раньше.
   */
  newGame?: boolean;
}

export interface EvaluateResult {
  /** Оценка лучшей линии со стороны белых. */
  eval: Eval;
  /** Главные линии в UCI, от лучшей к худшей; `lines[0][0]` — лучший ход. */
  lines: UCI[][];
  /** Оценки каждой линии MultiPV со стороны белых (индекс совпадает с `lines`). */
  lineEvals?: Eval[];
}

export interface Engine {
  /**
   * Ход ИИ уровня `level` в позиции `fen`. Отмена через `signal`: промис отклоняется
   * с `signal.reason` (по умолчанию DOMException `AbortError`), движок останавливается.
   * Нет легальных ходов — ошибка.
   */
  bestMove(fen: FEN, level: AiLevel, signal?: AbortSignal): Promise<UCI>;
  /** Оценка позиции полной силой движка (Skill Level 20). */
  evaluate(fen: FEN, opts: EvaluateOptions): Promise<EvaluateResult>;
  /** Останавливает движок; ждущие запросы отклоняются. */
  dispose(): void;
}

interface WorkerLike {
  onmessage: ((ev: { data: unknown }) => void) | null;
  onerror: ((ev: { message?: string }) => void) | null;
  postMessage(msg: string): void;
  terminate(): void;
}
type WorkerCtor = new (url: string) => WorkerLike;

/** Канал к движку в Web Worker (браузер). Скрипт движка сам является воркером и говорит по UCI. */
export function createWorkerTransport(url: string = DEFAULT_ENGINE_URL): EngineTransport {
  const W = (globalThis as { Worker?: WorkerCtor }).Worker;
  if (!W) {
    throw new Error(
      'createEngine: Web Worker недоступен. В Node используйте createNodeEngine() из @chess/chess-core/node.',
    );
  }
  const worker = new W(url);
  const lineListeners: ((line: string) => void)[] = [];
  const errorListeners: ((e: Error) => void)[] = [];
  worker.onmessage = (ev) => {
    if (typeof ev.data !== 'string') return;
    for (const line of ev.data.split('\n')) for (const l of lineListeners) l(line);
  };
  worker.onerror = (ev) => {
    const err = new Error(`Stockfish worker: ${ev.message ?? 'ошибка загрузки'}`);
    for (const l of errorListeners) l(err);
  };
  return {
    post: (cmd) => worker.postMessage(cmd),
    onLine: (l) => void lineListeners.push(l),
    onError: (l) => void errorListeners.push(l),
    terminate: () => worker.terminate(),
  };
}

function abortReason(signal: AbortSignal): unknown {
  return signal.reason ?? new DOMException('Aborted', 'AbortError');
}

interface SearchResult {
  best: UCI | null;
  /** Последняя точная оценка по каждой линии MultiPV (индекс = multipv - 1). */
  lines: UciInfo[];
}

export function createEngine(options: EngineOptions = {}): Engine {
  const random = options.random ?? Math.random;
  let transport: EngineTransport | null = null;
  let ready: Promise<void> | null = null;
  let disposed = false;
  let fatal: Error | null = null;
  // Текущий обработчик вывода; движок обслуживает один запрос за раз.
  let onLine: ((line: string) => void) | null = null;
  let onFail: ((e: Error) => void) | null = null;
  const setOptions = new Map<string, string>();
  // Очередь: запросы выполняются строго по одному.
  let queue: Promise<unknown> = Promise.resolve();

  function fail(e: Error): void {
    fatal ??= e;
    onFail?.(e);
  }

  function ensureStarted(): Promise<void> {
    if (ready) return ready;
    const t =
      typeof options.transport === 'function'
        ? options.transport()
        : (options.transport ?? createWorkerTransport(options.workerUrl));
    transport = t;
    t.onLine((line) => onLine?.(line.trim()));
    t.onError(fail);
    ready = waitFor('uci', (l) => l === 'uciok').then(() =>
      applyOptions({ Threads: ENGINE_THREADS, Hash: ENGINE_HASH_MB }),
    );
    return ready;
  }

  /** Отправляет команду и ждёт строку, на которой `done` вернёт true. */
  function waitFor(cmd: string, done: (line: string) => boolean): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      if (fatal) return reject(fatal);
      onFail = reject;
      onLine = (line) => {
        if (done(line)) {
          onLine = null;
          onFail = null;
          resolve();
        }
      };
      transport!.post(cmd);
    });
  }

  async function applyOptions(opts: Record<string, number>): Promise<void> {
    let changed = false;
    for (const [name, v] of Object.entries(opts)) {
      const value = String(v);
      if (setOptions.get(name) === value) continue;
      transport!.post(`setoption name ${name} value ${value}`);
      setOptions.set(name, value);
      changed = true;
    }
    if (changed) await waitFor('isready', (l) => l === 'readyok');
  }

  function go(fen: FEN, goCmd: string, signal?: AbortSignal): Promise<SearchResult> {
    return new Promise<SearchResult>((resolve, reject) => {
      if (fatal) return reject(fatal);
      const lines: UciInfo[] = [];
      let aborted = false;
      const onAbort = () => {
        aborted = true;
        transport!.post('stop');
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      const finish = () => {
        signal?.removeEventListener('abort', onAbort);
        onLine = null;
        onFail = null;
      };
      onFail = (e) => {
        finish();
        reject(e);
      };
      onLine = (line) => {
        const info = parseInfo(line);
        if (info) {
          if (!info.bound) lines[info.multipv - 1] = info;
          return;
        }
        const bm = parseBestMove(line);
        if (!bm) return;
        finish();
        if (aborted && signal) reject(abortReason(signal));
        else resolve({ best: bm.move, lines: lines.filter(Boolean) });
      };
      transport!.post(`position fen ${fen}`);
      transport!.post(goCmd);
    });
  }

  /** Ставит задачу в очередь; отменённая до старта задача движок не трогает. */
  function enqueue<T>(signal: AbortSignal | undefined, job: () => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      if (disposed) throw new Error('Engine disposed');
      if (signal?.aborted) throw abortReason(signal);
      await ensureStarted();
      if (signal?.aborted) throw abortReason(signal);
      return job();
    };
    const p = queue.then(run, run);
    queue = p.catch(() => undefined);
    if (!signal) return p;
    // Отмена снаружи срабатывает сразу, даже если задача ещё ждёт в очереди.
    return new Promise<T>((resolve, reject) => {
      if (signal.aborted) return reject(abortReason(signal));
      const onAbort = () => reject(abortReason(signal));
      signal.addEventListener('abort', onAbort, { once: true });
      p.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
    });
  }

  function legalUcis(fen: FEN): UCI[] {
    return createGame(fen)
      .legalMoves()
      .map((m) => m.uci);
  }

  return {
    bestMove(fen, level, signal) {
      const params = AI_LEVEL_PARAMS[level];
      if (!params) return Promise.reject(new Error(`Неизвестный уровень ИИ: ${String(level)}`));
      let legal: UCI[];
      try {
        legal = legalUcis(fen);
      } catch (e) {
        return Promise.reject(e instanceof Error ? e : new Error(String(e)));
      }
      if (legal.length === 0) return Promise.reject(new Error('Нет легальных ходов'));
      if (signal?.aborted) return Promise.reject(abortReason(signal));
      if (params.randomMoveChance > 0 && random() < params.randomMoveChance) {
        const i = Math.min(legal.length - 1, Math.floor(random() * legal.length));
        return Promise.resolve(legal[i]!);
      }
      return enqueue(signal, async () => {
        await applyOptions({ 'Skill Level': params.skill, MultiPV: 1 });
        const r = await go(fen, `go depth ${params.depth} movetime ${params.movetimeMs}`, signal);
        if (!r.best) throw new Error('Движок не вернул ход');
        return r.best;
      });
    },

    evaluate(fen, opts) {
      const { depth, multiPv = 1, signal, newGame = false } = opts;
      let game;
      try {
        game = createGame(fen);
      } catch (e) {
        return Promise.reject(e instanceof Error ? e : new Error(String(e)));
      }
      const status = game.status();
      if (game.legalMoves().length === 0) {
        // Мат на доске — { mate, 0 }; пат — 0. Движок тут ничего не считает.
        const ev: Eval = status.reason === 'checkmate' ? { type: 'mate', value: 0 } : { type: 'cp', value: 0 };
        return Promise.resolve({ eval: ev, lines: [] });
      }
      const side = game.turn();
      return enqueue(signal, async () => {
        if (newGame) {
          // Сброс в той же задаче очереди, что и расчёт: чужой запрос между ними не влезет.
          transport!.post('ucinewgame');
          await waitFor('isready', (l) => l === 'readyok');
        }
        await applyOptions({ 'Skill Level': 20, MultiPV: Math.max(1, Math.floor(multiPv)) });
        const r = await go(fen, `go depth ${Math.max(1, Math.floor(depth))}`, signal);
        const top = r.lines[0];
        const ev: Eval = top ? toWhitePov(top.score, side) : { type: 'cp', value: 0 };
        const lines = r.lines.map((l) => l.pv);
        const lineEvals = r.lines.map((l) => toWhitePov(l.score, side));
        if (lines.length === 0 && r.best) lines.push([r.best]);
        return { eval: ev, lines, lineEvals };
      });
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      fail(new Error('Engine disposed'));
      if (transport) {
        transport.post('quit');
        transport.terminate();
      }
    },
  };
}
