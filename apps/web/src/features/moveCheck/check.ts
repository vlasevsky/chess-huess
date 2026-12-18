// «Проверка хода» (CHE-44): класс одного полухода теми же правилами, что Game Review (CHE-41).
import { classifyMove, createGame, isSacrifice, REVIEW_DEPTH, type Engine } from '@chess/chess-core';
import type { FEN, MoveClass, UCI } from '@chess/contract';

/** Глубина проверки — как у разбора: один источник оценок для партии, разбора и карточки. */
export const CHECK_DEPTH = REVIEW_DEPTH;
/** Нет ответа движка за это время — «Не удалось проверить», проверка не списывается. */
export const CHECK_TIMEOUT_MS = 10_000;

/**
 * Результат проверки — только номер полухода и класс. Лучший ход и линии движка
 * дальше этого модуля не уходят: ни в стор, ни в localStorage, ни в DOM.
 */
export interface MoveCheckResult {
  ply: number;
  cls: MoveClass;
}

export interface MoveCheckInput {
  /** Позиция до проверяемого хода. */
  fenBefore: FEN;
  /** Сам ход. */
  uci: UCI;
  /** Номер полухода от начала партии (0 — первый ход белых). */
  ply: number;
}

/**
 * Класс хода: `evaluate` до и после хода (`depth`, `multiPv 1`), `isBest` по `lines[0][0]`,
 * жертва — по главной линии после хода, как в `analyzeGame`.
 */
export async function classifyPlayedMove(
  engine: Engine,
  { fenBefore, uci, ply }: MoveCheckInput,
  opts: { depth?: number; signal?: AbortSignal } = {},
): Promise<MoveCheckResult> {
  const depth = opts.depth ?? CHECK_DEPTH;
  const game = createGame(fenBefore);
  const color = game.turn();
  const onlyMove = game.legalMoves().length === 1;
  const made = game.move(uci);
  if (!made) throw new Error('Проверка хода: ход нелегален в этой позиции');
  const before = await engine.evaluate(fenBefore, { depth, multiPv: 1, signal: opts.signal });
  const after = await engine.evaluate(game.fen(), { depth, multiPv: 1, signal: opts.signal });
  const cls = classifyMove(before.eval, after.eval, color, {
    isBest: before.lines[0]?.[0] === made.uci,
    onlyMove,
    isSacrifice: !onlyMove && isSacrifice(fenBefore, made.uci, after.lines[0] ?? []),
  });
  return { ply, cls };
}

/**
 * Проверка на своём экземпляре движка: создаётся на клик и закрывается после (у движка одна
 * очередь, проверка не должна задерживать ход ИИ). Больше `timeoutMs` — ошибка.
 */
export async function runMoveCheck(
  input: MoveCheckInput,
  createEngine: () => Engine,
  opts: { depth?: number; timeoutMs?: number } = {},
): Promise<MoveCheckResult> {
  const engine = createEngine();
  const ac = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error('Проверка хода: движок не ответил');
      ac.abort(err);
      reject(err);
    }, opts.timeoutMs ?? CHECK_TIMEOUT_MS);
  });
  try {
    return await Promise.race([classifyPlayedMove(engine, input, { depth: opts.depth, signal: ac.signal }), timeout]);
  } finally {
    clearTimeout(timer);
    engine.dispose();
  }
}
