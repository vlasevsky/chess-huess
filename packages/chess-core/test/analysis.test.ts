import { MOVE_CLASSES, type Analysis, type Color, type Eval, type MoveClass, type UCI } from '@chess/contract';
import { afterAll, describe, expect, it } from 'vitest';
import {
  MOVE_BADGE,
  TITLES,
  analyzeGame,
  classifyMove,
  evalCurve,
  isSacrifice,
  keyMoments,
  moveAccuracy,
  moveLoss,
  sideAccuracy,
  summarizeGame,
  whiteWinPercent,
  winPercentFromCp,
  type Engine,
  type EvaluateResult,
} from '../src/index';
import { replayPgn } from '../src/analysis/replay';
import { createNodeEngine } from '../src/node';

const cp = (value: number): Eval => ({ type: 'cp', value });
const mate = (value: number): Eval => ({ type: 'mate', value });

/** Сантипешки белых, при которых у белых ровно `w` win%. */
function cpForWin(w: number): number {
  return -Math.log(2 / ((w - 50) / 50 + 1) - 1) / 0.00368208;
}

/** Ход белых из позиции с win% 60, потерявший ровно `loss` win%. */
function whiteMoveLosing(loss: number): [Eval, Eval] {
  return [cp(cpForWin(60)), cp(cpForWin(60 - loss))];
}

describe('win%', () => {
  it('формула и обрезка ±1000', () => {
    expect(winPercentFromCp(0)).toBe(50);
    expect(winPercentFromCp(100)).toBeCloseTo(59.1, 1);
    expect(winPercentFromCp(-100)).toBeCloseTo(40.9, 1);
    expect(winPercentFromCp(5000)).toBe(winPercentFromCp(1000));
    expect(winPercentFromCp(1000)).toBeCloseTo(97.5, 1);
  });

  it('мат = 100/0, мат на доске — проиграл тот, кто ходит', () => {
    expect(whiteWinPercent(mate(3), 'b')).toBe(100);
    expect(whiteWinPercent(mate(-2), 'w')).toBe(0);
    expect(whiteWinPercent(mate(0), 'b')).toBe(100);
    expect(whiteWinPercent(mate(0), 'w')).toBe(0);
  });

  it('потеря считается для ходящего, у чёрных — зеркально', () => {
    expect(moveLoss(cp(0), cp(0), 'w').loss).toBe(0);
    // Чёрные: было 0, стало +300 у белых — чёрные потеряли.
    const l = moveLoss(cp(0), cp(300), 'b');
    expect(l.before).toBe(50);
    expect(l.loss).toBeCloseTo(winPercentFromCp(300) - 50, 6);
    // Улучшение позиции не даёт отрицательной потери.
    expect(moveLoss(cp(0), cp(200), 'w').loss).toBe(0);
  });

  it('−300 в уже проигранной позиции — не зевок', () => {
    expect(classifyMove(cp(-900), cp(-1200), 'w', {})).not.toBe('blunder');
  });
});

describe('classifyMove: пороги по потере win%', () => {
  const ctx = {};
  it.each([
    [0.4, 'best'],
    [0.6, 'excellent'],
    [2, 'excellent'],
    [2.1, 'good'],
    [5, 'good'],
    [5.1, 'inaccuracy'],
    [10, 'inaccuracy'],
    [10.1, 'mistake'],
    [20, 'mistake'],
    [20.1, 'blunder'],
    [55, 'blunder'],
  ] as [number, MoveClass][])('потеря %s → %s', (loss, expected) => {
    const [b, a] = whiteMoveLosing(loss);
    expect(classifyMove(b, a, 'w', ctx)).toBe(expected);
  });

  it('без ctx максимум — excellent', () => {
    expect(classifyMove(cp(0), cp(0), 'w')).toBe('excellent');
    expect(classifyMove(cp(100), mate(0), 'w')).toBe('excellent');
  });

  it('ход движка = best даже с шумом оценки', () => {
    const [b, a] = whiteMoveLosing(3);
    expect(classifyMove(b, a, 'w', { isBest: true })).toBe('best');
  });

  it('единственный ход = forced (даже если это мат), обычный матующий ход = best', () => {
    expect(classifyMove(cp(0), cp(800), 'b', { onlyMove: true })).toBe('forced');
    expect(classifyMove(cp(500), mate(0), 'w', { legalMoveCount: 1 })).toBe('forced');
    expect(classifyMove(cp(500), mate(0), 'w', { legalMoveCount: 3 })).toBe('best');
  });

  it('book выставляется только при ctx.isBook, но forced важнее book', () => {
    const [b, a] = whiteMoveLosing(15);
    expect(classifyMove(b, a, 'w', { isBook: true })).toBe('book');
    expect(classifyMove(b, a, 'w', { isBook: true, legalMoveCount: 1 })).toBe('forced');
    expect(classifyMove(b, a, 'w', {})).not.toBe('book');
  });

  it('great: единственный хороший ход (вторая линия теряет ≥ 0.10 EP), но не обратное взятие и не при EP ≥ 0.95', () => {
    const [b, a] = whiteMoveLosing(1); // before = 0.60, after = 0.59, loss = 0.01 <= 0.02
    expect(classifyMove(b, a, 'w', { secondBestEp: 0.49 })).toBe('great');
    // Разрыв меньше 0.10 — не great.
    expect(classifyMove(b, a, 'w', { secondBestEp: 0.52 })).toBe('excellent');
    // Обратное взятие — не great.
    expect(classifyMove(b, a, 'w', { secondBestEp: 0.45, isRecapture: true, isBest: true })).toBe('best');
    // Уже выигранная позиция (beforeEp >= 0.95) — не great.
    const won = cp(cpForWin(96));
    expect(classifyMove(won, won, 'w', { secondBestEp: 0.5, isBest: true })).toBe('best');
    // brilliant важнее great.
    expect(classifyMove(b, a, 'w', { isSacrifice: true, secondBestEp: 0.45, isBest: true })).toBe('brilliant');
  });

  it('miss: соперник ошибся (≥ 0.10), был выигрыш (≥ 0.70), упущен (< 0.70, потеря ≥ 0.05), но after ≥ 0.30', () => {
    const before = cp(cpForWin(78));
    const afterMiss = cp(cpForWin(60)); // потеря 0.18 >= 0.05, after = 0.60 in [0.30, 0.70)
    expect(classifyMove(before, afterMiss, 'w', { prevOpponentLoss: 0.15 })).toBe('miss');
    // Если соперник не ошибался (< 0.10) — обычная mistake.
    expect(classifyMove(before, afterMiss, 'w', { prevOpponentLoss: 0.05 })).toBe('mistake');
    // Если after упал ниже 0.30 — это уже blunder, а не miss.
    const afterBlunder = cp(cpForWin(20));
    expect(classifyMove(before, afterBlunder, 'w', { prevOpponentLoss: 0.25 })).toBe('blunder');
  });
});

describe('«Блестящий»', () => {
  // Детский мат Филидора: 1. Qg8+ Rxg8 2. Nf7#.
  const FEN = 'r6k/6pp/7N/8/2Q5/8/6PP/6K1 w - - 0 1';

  it('жертва ферзя с матом — жертва', () => {
    expect(isSacrifice(FEN, 'c4g8', ['a8g8', 'h6f7'])).toBe(true);
  });

  it('взятие обратно — не жертва', () => {
    // 1. e4 d5 2. exd5, чёрные берут обратно ферзём.
    const fen = 'rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2';
    expect(isSacrifice(fen, 'd8d5', ['b1c3', 'd5a5'])).toBe(false);
  });

  it('отданная пешка — не жертва', () => {
    // Королевский гамбит: 2. f4, чёрные берут.
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    expect(isSacrifice(fen, 'f2f4', ['e5f4'])).toBe(false);
  });

  it('висящая фигура, которую не взяли, — не жертва', () => {
    expect(isSacrifice(FEN, 'c4g8', [])).toBe(false);
  });

  const base = { isBest: true, isSacrifice: true };
  it('учебная жертва в равной позиции = brilliant', () => {
    expect(classifyMove(cp(0), mate(2), 'w', base)).toBe('brilliant');
  });
  it('жертва в уже выигранной позиции (win% > 90) — нет', () => {
    expect(classifyMove(mate(3), mate(2), 'w', base)).toBe('best');
    expect(classifyMove(cp(700), cp(800), 'w', base)).toBe('best');
  });
  it('после хода хуже 50% — нет', () => {
    expect(classifyMove(cp(-200), cp(-200), 'w', base)).toBe('best');
  });
  it('некорректная жертва = mistake/blunder', () => {
    expect(classifyMove(cp(0), cp(-900), 'w', { isSacrifice: true })).toBe('blunder');
    const [b, a] = whiteMoveLosing(15);
    expect(classifyMove(b, a, 'w', { isSacrifice: true })).toBe('mistake');
  });
  it('единственный ход — forced, а не brilliant', () => {
    expect(classifyMove(cp(0), mate(2), 'w', { ...base, onlyMove: true })).toBe('forced');
  });
  it('не ход движка, но потеря ≤ 2 — brilliant; > 2 — нет', () => {
    const [b1, a1] = whiteMoveLosing(1.5);
    expect(classifyMove(b1, a1, 'w', { isSacrifice: true })).toBe('brilliant');
    const [b2, a2] = whiteMoveLosing(3);
    expect(classifyMove(b2, a2, 'w', { isSacrifice: true })).toBe('good');
  });
});

describe('точность', () => {
  it('точность хода', () => {
    expect(moveAccuracy(0)).toBeCloseTo(99.9999, 3);
    expect(moveAccuracy(10)).toBeCloseTo(63.585, 2);
    expect(moveAccuracy(100)).toBe(0);
  });
  it('сторона: среднее арифметического и гармонического, до 0.1', () => {
    // (75 + 2/(1/100 + 1/50)) / 2 = (75 + 66.667) / 2 = 70.83
    expect(sideAccuracy([100, 50])).toBe(70.8);
    // Нулевой ход в гармоническом считается как 1: (50 + 2/(0.01 + 1)) / 2 = 25.99
    expect(sideAccuracy([100, 0])).toBe(26);
    expect(sideAccuracy([])).toBe(100);
    expect(sideAccuracy([90, 90, 90])).toBe(90);
  });
});

describe('MOVE_BADGE', () => {
  it.each([
    ['brilliant', '!!', 'Блестящий', 'Блестящие'],
    ['great', '!', 'Великолепный', 'Великолепные'],
    ['best', '★', 'Лучший', 'Лучшие'],
    ['excellent', '✓', 'Отличный', 'Отличные'],
    ['good', '✓', 'Хороший', 'Хорошие'],
    ['book', '≡', 'Книжный', 'Книжные'],
    ['inaccuracy', '?!', 'Неточность', 'Неточности'],
    ['mistake', '?', 'Ошибка', 'Ошибки'],
    ['miss', '✕', 'Промах', 'Промахи'],
    ['blunder', '??', 'Зевок', 'Зевки'],
    ['forced', '→', 'Вынужденный', 'Вынужденные'],
  ] as [MoveClass, string, string, string][])('%s: %s %s', (cls, mark, label, plural) => {
    expect(MOVE_BADGE[cls]).toMatchObject({ mark, label, plural, color: `--color-class-${cls}` });
  });

  it('все классы контракта, у каждого своё название (CHE-249)', () => {
    expect(Object.keys(MOVE_BADGE).sort()).toEqual([...MOVE_CLASSES].sort());
    expect(new Set(MOVE_CLASSES.map((cls) => MOVE_BADGE[cls].label)).size).toBe(MOVE_CLASSES.length);
  });
});

/** Поддельный движок: оценки и линии по FEN. */
function scriptedEngine(table: Record<string, EvaluateResult>) {
  const calls: { fen: string; depth: number; multiPv?: number; newGame?: boolean }[] = [];
  let disposed = false;
  const engine: Engine = {
    bestMove: () => Promise.reject(new Error('не нужен')),
    evaluate(fen, opts) {
      calls.push({ fen, depth: opts.depth, multiPv: opts.multiPv, newGame: opts.newGame });
      if (opts.signal?.aborted) return Promise.reject(opts.signal.reason);
      const r = table[fen];
      return r ? Promise.resolve(r) : Promise.reject(new Error(`нет оценки для ${fen}`));
    },
    dispose: () => void (disposed = true),
  };
  return { engine, calls, isDisposed: () => disposed };
}

/** Таблица для scriptedEngine из PGN: оценки (со стороны белых) и линии по позициям. */
function tableFor(pgn: string, evals: Eval[], lines: UCI[][]): Record<string, EvaluateResult> {
  const r = replayPgn(pgn);
  const fens = [r.initialFen, ...r.moves.map((m) => m.fenAfter)];
  expect(evals).toHaveLength(fens.length);
  return Object.fromEntries(fens.map((f, i) => [f, { eval: evals[i]!, lines: lines[i] ? [lines[i]!] : [] }]));
}

const PHILIDOR = `[SetUp "1"]
[FEN "r6k/6pp/7N/8/2Q5/8/6PP/6K1 w - - 0 1"]

1. Qg8+ Rxg8 2. Nf7#`;

describe('analyzeGame (поддельный движок)', () => {
  const table = tableFor(
    PHILIDOR,
    [cp(0), mate(2), mate(1), mate(0)],
    [['c4g8', 'a8g8', 'h6f7'], ['a8g8', 'h6f7'], ['h6f7'], []],
  );

  it('классы, линии, точность, прогресс', async () => {
    const s = scriptedEngine(table);
    const progress: [number, number][] = [];
    const a = await analyzeGame(PHILIDOR, {
      depth: 12,
      engine: s.engine,
      onProgress: (p, t) => progress.push([p, t]),
    });
    expect(a.moves.map((m) => m.classification)).toEqual(['brilliant', 'forced', 'best']);
    expect(a.moves.map((m) => m.ply)).toEqual([1, 2, 3]);
    expect(a.moves[0]!.bestMove).toBe('c4g8');
    expect(a.moves[0]!.bestLine).toEqual(['c4g8', 'a8g8', 'h6f7']);
    expect(a.moves[0]!.evalBefore).toEqual(cp(0));
    expect(a.moves[2]!.evalAfter).toEqual(mate(0));
    // У чёрных единственный ход Rxg8 — forced, поэтому не раздувает точность до 100% (CHE-96).
    expect(a.accuracy).toEqual({ w: 100, b: 0 });
    expect(a.gameId).toBe('');
    expect(a.engine).toBe('stockfish-19-lite-wasm');
    expect(a.depth).toBe(12);
    expect(progress).toEqual([
      [1, 3],
      [2, 3],
      [3, 3],
    ]);
    expect(s.calls).toHaveLength(4);
    expect(s.calls.every((c) => c.depth === 12 && c.multiPv === 2)).toBe(true);
    expect(s.isDisposed()).toBe(false); // чужой движок не закрываем
  });

  it('чужой движок сбрасывается ucinewgame перед первой позицией, позиции — по порядку', async () => {
    const s = scriptedEngine(table);
    await analyzeGame(PHILIDOR, { depth: 12, engine: s.engine });
    expect(s.calls.map((c) => c.newGame)).toEqual([true, false, false, false]);
    const r = replayPgn(PHILIDOR);
    expect(s.calls.map((c) => c.fen)).toEqual([r.initialFen, ...r.moves.map((m) => m.fenAfter)]);
  });

  it('gameId из опций', async () => {
    const a = await analyzeGame(PHILIDOR, { depth: 12, engine: scriptedEngine(table).engine, gameId: 'g-1' });
    expect(a.gameId).toBe('g-1');
  });

  it('отмена отклоняет промис с signal.reason', async () => {
    const ac = new AbortController();
    const s = scriptedEngine(table);
    const p = analyzeGame(PHILIDOR, {
      depth: 12,
      engine: s.engine,
      signal: ac.signal,
      onProgress: () => ac.abort(new Error('стоп')),
    });
    await expect(p).rejects.toThrow('стоп');
    expect(s.calls.length).toBeLessThan(4);
  });
});

// ── Итоги ──

/** Analysis из PGN и оценок (со стороны белых) по позициям; классы — через classifyMove. */
function analysisFor(pgn: string, evals: Eval[], best: UCI[] = [], override: Record<number, MoveClass> = {}): Analysis {
  const r = replayPgn(pgn);
  expect(evals).toHaveLength(r.moves.length + 1);
  const acc: Record<Color, number[]> = { w: [], b: [] };
  const moves = r.moves.map((m, i) => {
    const evalBefore = evals[i]!;
    const evalAfter = evals[i + 1]!;
    const bestMove = best[i] ?? m.uci;
    acc[m.color].push(moveAccuracy(moveLoss(evalBefore, evalAfter, m.color).loss));
    return {
      ply: m.ply,
      evalBefore,
      evalAfter,
      bestMove,
      bestLine: [bestMove],
      classification: override[m.ply] ?? classifyMove(evalBefore, evalAfter, m.color, { isBest: bestMove === m.uci }),
    };
  });
  return {
    gameId: '',
    engine: 'test',
    depth: 1,
    moves,
    accuracy: { w: sideAccuracy(acc.w), b: sideAccuracy(acc.b) },
    createdAt: '',
  };
}

const SCHOLAR = '1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7#';
const scholar = analysisFor(
  SCHOLAR,
  [cp(30), cp(30), cp(30), cp(20), cp(20), cp(-30), mate(1), mate(0)],
  ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'g1f3', 'g7g6', 'h5f7'],
);

describe('evalCurve и keyMoments', () => {
  it('кривая: старт + каждый полуход, win% белых', () => {
    const c = evalCurve(scholar);
    expect(c).toHaveLength(8);
    expect(c[0]).toBeCloseTo(winPercentFromCp(30), 6);
    expect(c.at(-2)).toBe(100);
    expect(c.at(-1)).toBe(100); // мат на доске, ходят чёрные
    expect(evalCurve({ ...scholar, moves: [] })).toEqual([]);
  });

  it('ошибки + самый большой перелом в каждую сторону', () => {
    const k = keyMoments(scholar);
    expect(k.map((m) => [m.ply, m.color, m.classification, m.turningPoint])).toEqual([
      [5, 'w', scholar.moves[4]!.classification, true],
      [6, 'b', 'blunder', true],
    ]);
    expect(k[0]!.swing).toBeLessThan(0);
    expect(k[1]!.swing).toBeGreaterThan(0);
  });
});

describe('summarizeGame', () => {
  it('детский мат: промах, лучший ход, счётчики', () => {
    const s = summarizeGame(scholar, SCHOLAR);
    expect(s.b.mainMiss).toMatchObject({ ply: 6, san: 'Nf6', classification: 'blunder', bestSan: 'g6' });
    expect(s.b.mainMiss!.loss).toBeGreaterThan(20);
    expect(s.w.mainMiss).toBeNull();
    expect(s.w.bestMove).toMatchObject({ ply: 7, san: 'Qxf7#', classification: 'best', bestSan: 'Qxf7#' });
    expect(s.b.bestMove).toBeNull();
    expect(s.b.counts.blunder).toBe(1);
    expect(Object.values(s.w.counts).reduce((a, b) => a + b, 0)).toBe(4);
    expect(s.w.accuracy).toBe(scholar.accuracy.w);
  });

  it('титулы детского мата', () => {
    const s = summarizeGame(scholar, SCHOLAR);
    expect(s.b.title).toBe('stoic_fighter');
    // Белые выиграли за 4 хода без ошибок: «Хладнокровный стратег» раньше «Штурма» по порядку.
    expect(s.w.accuracy).toBeGreaterThanOrEqual(90);
    expect(s.w.title).toBe('cold_strategist');
  });

  it('brilliant → «Искра гения» и лучший ход карточки', () => {
    const a = analysisFor(PHILIDOR, [cp(0), mate(2), mate(1), mate(0)], [], { 1: 'brilliant' });
    const s = summarizeGame(a, PHILIDOR);
    expect(s.w.title).toBe('spark');
    expect(s.w.bestMove).toMatchObject({ ply: 1, san: 'Qg8+', classification: 'brilliant' });
    expect(s.w.counts.brilliant).toBe(1);
  });

  it('зевок ферзя → «Щедрый даритель ферзей»', () => {
    // 1. e4 e5 2. Qh5 Nc6 3. Qxe5?? Nxe5 — ферзь потерян своим зевком.
    const pgn = '1. e4 e5 2. Qh5 Nc6 3. Qxe5+ Nxe5';
    const a = analysisFor(pgn, [cp(30), cp(30), cp(30), cp(0), cp(0), cp(-900), cp(-900)], ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'c6e5']);
    const s = summarizeGame(a, pgn);
    expect(a.moves[4]!.classification).toBe('blunder');
    expect(s.w.title).toBe('queen_giver');
    expect(s.b.bestMove).toMatchObject({ ply: 6, san: 'Nxe5' });
  });

  it('ничья → «Мирный дипломат», результат из заголовка', () => {
    const pgn = '[Result "1/2-1/2"]\n\n1. e4 e5 2. Nf3 Nc6 1/2-1/2';
    // Неточно (точность < 90), но без ошибок — иначе по порядку раньше был бы «Стратег».
    const a = analysisFor(pgn, [cp(0), cp(-80), cp(0), cp(-80), cp(0)], ['d2d4', 'd7d5', 'd2d4', 'd7d5']);
    const s = summarizeGame(a, pgn);
    expect(s.w.accuracy).toBeLessThan(90);
    expect(s.w.title).toBe('diplomat');
    expect(s.b.title).toBe('diplomat');
  });

  it('отыгрался с ≤ 15% → «Восставший из пепла»', () => {
    const pgn = '[Result "0-1"]\n\n1. e4 e5 2. Nf3 Nc6 0-1';
    const a = analysisFor(pgn, [cp(20), cp(700), cp(700), cp(700), cp(-50)], [], { 1: 'best', 2: 'blunder', 4: 'best' });
    expect(summarizeGame(a, pgn).b.title).toBe('phoenix');
  });

  it('долго хуже и не проиграл → «Железная защита»; ≥ 3 ошибок и не проиграл → «Авантюрист»', () => {
    const pgn = '[Result "1/2-1/2"]\n\n1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. Ng1 Ng8 5. Nf3 Nf6 1/2-1/2';
    const evals = Array.from({ length: 11 }, () => cp(-400));
    const a = analysisFor(pgn, evals);
    expect(summarizeGame(a, pgn).w.title).toBe('iron_defense');
    const b = analysisFor(pgn, Array.from({ length: 11 }, () => cp(0)), [], { 1: 'mistake', 3: 'mistake', 5: 'mistake' });
    expect(summarizeGame(b, pgn).w.title).toBe('daring_adventurer');
  });

  it('дважды наказал ошибку ходом best → «Мастер ловушек»', () => {
    const pgn = '[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 1-0';
    const a = analysisFor(pgn, Array.from({ length: 7 }, () => cp(0)), [], {
      2: 'mistake', 3: 'best', 4: 'mistake', 5: 'best', 1: 'inaccuracy',
    });
    // Без жертв и зевков; точность 100, но «Ловушки» раньше «Стратега».
    expect(summarizeGame(a, pgn).w.title).toBe('trap_master');
  });

  it('все 11 титулов названы', () => {
    expect(Object.keys(TITLES)).toHaveLength(11);
  });

  it('CHE-250: партия из 4 книжных ходов — точности нет, а не 0% и не 99%; classCounts покрывает 11 классов', () => {
    const pgn = '[Result "1/2-1/2"]\n\n1. e4 e5 2. Nf3 Nc6 1/2-1/2';
    const a = analysisFor(pgn, [cp(0), cp(0), cp(0), cp(0), cp(0)], [], {
      1: 'book', 2: 'book', 3: 'book', 4: 'book',
    });
    const s = summarizeGame(a, pgn);
    expect(s.w.accuracy).toBeNull();
    expect(s.b.accuracy).toBeNull();
    expect(s.w.classCounts.book).toBe(2);
    expect(s.b.classCounts.book).toBe(2);
    expect(Object.keys(s.w.classCounts)).toHaveLength(11);
  });

  it('CHE-250: измеренный ноль остаётся нулём; у соперника без оценённых ходов — null', () => {
    const pgn = '[Result "0-1"]\n\n1. e4 e5 2. Nf3 Nc6 0-1';
    const a = analysisFor(pgn, [cp(0), cp(0), cp(0), cp(0), cp(0)], [], { 1: 'book', 2: 'book', 3: 'blunder', 4: 'forced' });
    const s = summarizeGame({ ...a, accuracy: { w: 0, b: 0 } }, pgn);
    expect(s.w.accuracy).toBe(0);
    expect(s.b.accuracy).toBeNull();
  });

  it('CHE-96: great → «Искра гения», 3+ miss → «Упустивший удачу», keyMoments включает great и miss', () => {
    const pgn = '[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 1-0';
    const evals = Array.from({ length: 7 }, () => cp(0));
    const withGreat = analysisFor(pgn, evals, [], { 1: 'great' });
    expect(summarizeGame(withGreat, pgn).w.title).toBe('spark');
    expect(keyMoments(withGreat).some((k) => k.classification === 'great')).toBe(true);

    const withMisses = analysisFor(pgn, evals, [], { 1: 'miss', 3: 'miss', 5: 'miss' });
    expect(summarizeGame(withMisses, pgn).w.title).toBe('missed_chance');
    expect(keyMoments(withMisses).filter((k) => k.classification === 'miss')).toHaveLength(3);
  });

  it('PGN не совпадает с разбором — ошибка', () => {
    expect(() => summarizeGame(scholar, '1. e4 e5')).toThrow();
  });
});

describe('analyzeGame (Stockfish)', () => {
  const engine = createNodeEngine();
  afterAll(() => engine.dispose());

  it('детский мат: Nf6 — зевок, Qxf7# — best', async () => {
    const a = await analyzeGame(SCHOLAR, { depth: 10, engine });
    expect(a.moves).toHaveLength(7);
    expect(a.moves[5]!.classification).toBe('blunder');
    expect(a.moves[6]!.classification).toBe('best');
    expect(a.moves[6]!.evalAfter).toEqual(mate(0));
    expect(a.accuracy.w).toBeGreaterThan(a.accuracy.b);
    const s = summarizeGame(a, SCHOLAR);
    expect(s.b.mainMiss?.ply).toBe(6);
  }, 60_000);

  it('детерминизм: тот же PGN и глубина дают тот же Analysis на «грязном» и на свежем движке', async () => {
    const strip = (a: Analysis) => ({ ...a, createdAt: '' });
    // Движок уже что-то считал: хеш занят чужими позициями.
    await engine.evaluate('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', { depth: 12 });
    const dirty = await analyzeGame(SCHOLAR, { depth: 10, engine });
    const fresh = createNodeEngine();
    try {
      const clean = await analyzeGame(SCHOLAR, { depth: 10, engine: fresh });
      expect(strip(dirty)).toEqual(strip(clean));
    } finally {
      fresh.dispose();
    }
  }, 60_000);
});
