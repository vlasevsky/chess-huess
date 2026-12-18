import { afterAll, describe, expect, it } from 'vitest';
import {
  ENGINE_HASH_MB,
  ENGINE_THREADS,
  START_FEN,
  createEngine,
  createGame,
  type Engine,
  type EngineTransport,
} from '../src/index';
import { createNodeEngine } from '../src/node';

/** Поддельный движок: отвечает по UCI, `go` висит до `stop` или ручного `finish()`. */
function fakeTransport() {
  const sent: string[] = [];
  let emit: (l: string) => void = () => undefined;
  let searching = false;
  const t: EngineTransport = {
    post(cmd) {
      sent.push(cmd);
      queueMicrotask(() => {
        if (cmd === 'uci') emit('uciok');
        else if (cmd === 'isready') emit('readyok');
        else if (cmd.startsWith('go')) {
          searching = true;
          emit('info depth 1 multipv 1 score cp 12 pv e2e4');
        } else if (cmd === 'stop' && searching) {
          searching = false;
          emit('bestmove e2e4');
        }
      });
    },
    onLine: (l) => void (emit = l),
    onError: () => undefined,
    terminate: () => undefined,
  };
  return {
    t,
    sent,
    finish(move = 'd2d4') {
      searching = false;
      emit(`bestmove ${move}`);
    },
  };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('createEngine (поддельный транспорт)', () => {
  it('отмена во время расчёта шлёт stop и отклоняет промис AbortError', async () => {
    const f = fakeTransport();
    const engine = createEngine({ transport: f.t, random: () => 0.99 });
    const ac = new AbortController();
    const p = engine.bestMove(START_FEN, 5, ac.signal);
    await tick();
    await tick();
    expect(f.sent.some((c) => c.startsWith('go depth'))).toBe(true);
    ac.abort();
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    await tick();
    expect(f.sent).toContain('stop');
    // Движок снова свободен.
    const next = engine.bestMove(START_FEN, 5);
    await tick();
    await tick();
    f.finish('g1f3');
    await expect(next).resolves.toBe('g1f3');
  });

  it('уже отменённый сигнал — сразу AbortError, движок не трогаем', async () => {
    const f = fakeTransport();
    const engine = createEngine({ transport: f.t });
    await expect(engine.bestMove(START_FEN, 3, AbortSignal.abort())).rejects.toMatchObject({ name: 'AbortError' });
    expect(f.sent).toEqual([]);
  });

  it('запросы идут по очереди, отменённый в очереди не запускается', async () => {
    const f = fakeTransport();
    const engine = createEngine({ transport: f.t, random: () => 0.99 });
    const first = engine.bestMove(START_FEN, 5);
    const ac = new AbortController();
    const second = engine.bestMove(START_FEN, 5, ac.signal);
    ac.abort();
    await expect(second).rejects.toMatchObject({ name: 'AbortError' });
    await tick();
    await tick();
    f.finish('c2c4');
    await expect(first).resolves.toBe('c2c4');
    expect(f.sent.filter((c) => c.startsWith('go')).length).toBe(1);
  });

  it('младший уровень иногда играет случайный легальный ход без движка', async () => {
    const f = fakeTransport();
    const engine = createEngine({ transport: f.t, random: () => 0 });
    const legal = createGame().legalMoves().map((m) => m.uci);
    const mv = await engine.bestMove(START_FEN, 1);
    expect(legal).toContain(mv);
    expect(f.sent).toEqual([]);
  });

  it('dispose отклоняет ждущие запросы', async () => {
    const f = fakeTransport();
    const engine = createEngine({ transport: f.t, random: () => 0.99 });
    const p = engine.bestMove(START_FEN, 5);
    await tick();
    await tick();
    engine.dispose();
    await expect(p).rejects.toThrow('Engine disposed');
    await expect(engine.evaluate(START_FEN, { depth: 3 })).rejects.toThrow('Engine disposed');
  });

  it('после uci ставит Threads=1 и фиксированный Hash (детерминизм разбора)', async () => {
    const f = fakeTransport();
    const engine = createEngine({ transport: f.t });
    const p = engine.evaluate(START_FEN, { depth: 3 });
    await tick();
    await tick();
    f.finish('e2e4');
    await p;
    const opts = f.sent.slice(0, f.sent.indexOf('isready'));
    expect(opts).toEqual([
      'uci',
      `setoption name Threads value ${ENGINE_THREADS}`,
      `setoption name Hash value ${ENGINE_HASH_MB}`,
    ]);
    expect(ENGINE_THREADS).toBe(1);
  });

  it('evaluate с newGame шлёт ucinewgame до позиции, без него — нет', async () => {
    const f = fakeTransport();
    const engine = createEngine({ transport: f.t });
    const first = engine.evaluate(START_FEN, { depth: 3, newGame: true });
    for (let i = 0; i < 6; i++) await tick();
    f.finish('e2e4');
    await first;
    const reset = f.sent.indexOf('ucinewgame');
    expect(reset).toBeGreaterThan(0);
    expect(f.sent[reset + 1]).toBe('isready');
    expect(reset).toBeLessThan(f.sent.findIndex((c) => c.startsWith('position')));
    const second = engine.evaluate(START_FEN, { depth: 3 });
    for (let i = 0; i < 6; i++) await tick();
    f.finish('e2e4');
    await second;
    expect(f.sent.filter((c) => c === 'ucinewgame')).toHaveLength(1);
  });

  it('без Web Worker и транспорта — понятная ошибка при первом запросе, не при создании', async () => {
    const engine = createEngine({ random: () => 0.99 });
    await expect(engine.bestMove(START_FEN, 4)).rejects.toThrow(/Web Worker недоступен/);
  });
});

describe('Stockfish WASM в Node', () => {
  const engine: Engine = createNodeEngine({ random: () => 0.99 });
  afterAll(() => engine.dispose());

  it('bestMove возвращает легальный ход на каждом уровне', async () => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
    const legal = createGame(fen).legalMoves().map((m) => m.uci);
    for (const level of [1, 2, 3, 4, 5] as const) {
      expect(legal).toContain(await engine.bestMove(fen, level));
    }
  }, 30_000);

  it('старший уровень ставит мат в 1 и забирает подставленного ферзя', async () => {
    expect(await engine.bestMove('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 5)).toBe('a1a8');
    // Чёрный ферзь на d4 под ударом коня f3 и не защищён.
    expect(await engine.bestMove('rnb1kbnr/pppp1ppp/8/4p3/3qP3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 4', 5)).toBe(
      'f3d4',
    );
  }, 30_000);

  it('evaluate: оценка со стороны белых, MultiPV, мат', async () => {
    // Белые без ферзя: оценка отрицательная, кто бы ни ходил.
    const w = await engine.evaluate('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1', { depth: 8 });
    const b = await engine.evaluate('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR b KQkq - 0 1', { depth: 8 });
    expect(w.eval).toMatchObject({ type: 'cp' });
    expect(w.eval.value).toBeLessThan(-500);
    expect(b.eval.value).toBeLessThan(-500);

    const multi = await engine.evaluate(START_FEN, { depth: 8, multiPv: 3 });
    expect(multi.lines).toHaveLength(3);
    expect(new Set(multi.lines.map((l) => l[0])).size).toBe(3);

    // Мат в 1 за чёрных: со стороны белых — отрицательный мат.
    const m = await engine.evaluate('6k1/8/8/8/8/8/r4PPP/6K1 b - - 0 1', { depth: 6 });
    expect(m.eval).toEqual({ type: 'mate', value: -1 });
    expect(m.lines[0]?.[0]).toBe('a2a1');

    // Мат и пат на доске — без движка.
    expect(await engine.evaluate('R5k1/5ppp/8/8/8/8/5PPP/6K1 b - - 1 1', { depth: 5 })).toEqual({
      eval: { type: 'mate', value: 0 },
      lines: [],
    });
    expect(await engine.evaluate('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', { depth: 5 })).toEqual({
      eval: { type: 'cp', value: 0 },
      lines: [],
    });
  }, 30_000);

  it('отмена долгого расчёта возвращает управление быстро, движок остаётся рабочим', async () => {
    const ac = new AbortController();
    const started = Date.now();
    const p = engine.evaluate(START_FEN, { depth: 99, signal: ac.signal });
    setTimeout(() => ac.abort(), 200);
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    expect(Date.now() - started).toBeLessThan(2000);
    const legal = createGame().legalMoves().map((m) => m.uci);
    expect(legal).toContain(await engine.bestMove(START_FEN, 4));
  }, 30_000);

  it('позиция без ходов — ошибка', async () => {
    await expect(engine.bestMove('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', 5)).rejects.toThrow('Нет легальных ходов');
  });
});
