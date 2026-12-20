// Итоги разбора для Game Review и карточки (CHE-41, Q8–Q10). Считаются на клиенте
// из Analysis + PGN, детерминированно: онлайн оба игрока видят одно и то же.
import { MOVE_CLASSES, type Analysis, type Color, type FEN, type GameResult, type MoveAnalysis, type MoveClass, type SAN, type UCI } from '@chess/contract';
import { Chess } from 'chess.js';
import { MOVE_BADGE, MOVE_RATES, moveLoss, type MoveRate } from './classify';
import { replayPgn } from './replay';
import { moverOf, sideToMoveAfter, whiteWinPercent } from './win';

/** Кривая перевеса: win% белых в стартовой позиции и после каждого полухода. Пустой разбор — []. */
export function evalCurve(analysis: Analysis): number[] {
  const first = analysis.moves[0];
  if (!first) return [];
  return [
    whiteWinPercent(first.evalBefore, moverOf(first.ply)),
    ...analysis.moves.map((m) => whiteWinPercent(m.evalAfter, sideToMoveAfter(m.ply))),
  ];
}

export interface KeyMoment {
  ply: number;
  color: Color;
  classification: MoveClass;
  /** Изменение win% белых этим полуходом (+ — в пользу белых). */
  swing: number;
  /** Самый большой перелом партии в пользу одной из сторон. */
  turningPoint: boolean;
}

const KEY_CLASSES: ReadonlySet<MoveClass> = new Set(['brilliant', 'great', 'mistake', 'miss', 'blunder']);

/** Ключевые моменты: все `brilliant`/`great`/`mistake`/`miss`/`blunder` + самый большой перелом в каждую сторону. По порядку ходов. */
export function keyMoments(analysis: Analysis): KeyMoment[] {
  const curve = evalCurve(analysis);
  const swings = analysis.moves.map((_, i) => curve[i + 1]! - curve[i]!);
  let up = -1;
  let down = -1;
  swings.forEach((s, i) => {
    if (s > 0 && (up < 0 || s > swings[up]!)) up = i;
    if (s < 0 && (down < 0 || s < swings[down]!)) down = i;
  });
  const out: KeyMoment[] = [];
  analysis.moves.forEach((m, i) => {
    const turningPoint = i === up || i === down;
    if (!turningPoint && !KEY_CLASSES.has(m.classification)) return;
    out.push({ ply: m.ply, color: moverOf(m.ply), classification: m.classification, swing: swings[i]!, turningPoint });
  });
  return out;
}

/** Фановые титулы (Q10, CHE-96), в порядке проверки: побеждает первое совпадение. */
export const TITLES = {
  queen_giver: 'Щедрый даритель ферзей',
  missed_chance: 'Упустивший удачу',
  spark: 'Искра гения',
  phoenix: 'Восставший из пепла',
  iron_defense: 'Железная защита',
  trap_master: 'Мастер ловушек',
  cold_strategist: 'Хладнокровный стратег',
  blitz_assault: 'Стремительный штурм',
  daring_adventurer: 'Отважный авантюрист',
  diplomat: 'Мирный дипломат',
  stoic_fighter: 'Стойкий боец',
} as const;
export type TitleId = keyof typeof TITLES;

/** Пороги титулов (Q10, CHE-96). */
export const TITLE_RULES = {
  queenGiverBlunders: 2,
  missedChanceMisses: 3,
  phoenixMaxWin: 15,
  ironDefenseMaxWin: 30,
  ironDefensePlies: 10,
  trapMasterPunishes: 2,
  coldStrategistAccuracy: 90,
  blitzMaxMoves: 25,
  blitzAccuracy: 80,
  adventurerErrors: 3,
} as const;

/** Ход для карточки: главный промах или лучший ход. */
export interface MoveHighlight {
  ply: number;
  san: SAN;
  classification: MoveClass;
  /** Потеря win% ходящего. */
  loss: number;
  /** Лучший ход движка в позиции до хода. */
  bestMove: UCI;
  /** Он же в SAN; `null`, если движок хода не дал. */
  bestSan: SAN | null;
}

export interface SideSummary {
  /** Точность стороны (без `book` и `forced`, CHE-96). */
  accuracy: number;
  /** Сколько ходов с каждым из 5 переходных бейджей (до CHE-97). */
  counts: Record<MoveRate, number>;
  /** Сколько ходов в каждом из 11 классов (CHE-96). */
  classCounts: Record<MoveClass, number>;
  /** Наибольшая потеря среди `mistake`/`miss`/`blunder`; `null`, если их нет. */
  mainMiss: MoveHighlight | null;
  /** Первый `brilliant`/`great`, иначе `best`/`excellent`, сильнее всего наказавший ошибку соперника; иначе `null`. */
  bestMove: MoveHighlight | null;
  title: TitleId;
}

interface Row {
  a: MoveAnalysis;
  color: Color;
  san: SAN;
  fenBefore: FEN;
  fenAfter: FEN;
  loss: number;
}

const ERRORS: ReadonlySet<MoveClass> = new Set(['mistake', 'miss', 'blunder']);
const EXCLUDED_FROM_ACCURACY: ReadonlySet<MoveClass> = new Set(['book', 'forced']);

function queens(fen: FEN, color: Color): number {
  const q = color === 'w' ? 'Q' : 'q';
  return [...(fen.split(' ')[0] ?? '')].filter((ch) => ch === q).length;
}

function toSan(fen: FEN, uci: UCI): SAN | null {
  if (!uci) return null;
  try {
    return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
  } catch {
    return null;
  }
}

function highlight(r: Row): MoveHighlight {
  return {
    ply: r.a.ply,
    san: r.san,
    classification: r.a.classification,
    loss: r.loss,
    bestMove: r.a.bestMove,
    bestSan: toSan(r.fenBefore, r.a.bestMove),
  };
}

function outcome(result: GameResult, c: Color): 'win' | 'loss' | 'draw' | 'unknown' {
  if (result === '1/2-1/2') return 'draw';
  if (result === '*') return 'unknown';
  return (result === '1-0') === (c === 'w') ? 'win' : 'loss';
}

/**
 * Итоги для каждой стороны: точность, счётчики бейджей, главный промах, лучший ход, титул.
 * Результат берётся из заголовка PGN `[Result]` (сдача, время), иначе — по мату/пату на доске.
 * `analysis.moves` должны совпадать с ходами PGN по порядку.
 */
export function summarizeGame(analysis: Analysis, pgn: string): Record<Color, SideSummary> {
  const replay = replayPgn(pgn);
  if (replay.moves.length !== analysis.moves.length) {
    throw new Error(`summarizeGame: в PGN ${replay.moves.length} полуходов, в разборе ${analysis.moves.length}`);
  }
  const rows: Row[] = analysis.moves.map((a, i) => {
    const m = replay.moves[i]!;
    if (m.ply !== a.ply) throw new Error(`summarizeGame: полуход ${a.ply} не совпадает с PGN (${m.ply})`);
    return {
      a,
      color: m.color,
      san: m.san,
      fenBefore: m.fenBefore,
      fenAfter: m.fenAfter,
      loss: moveLoss(a.evalBefore, a.evalAfter, m.color).loss,
    };
  });
  const curve = evalCurve(analysis);
  const build = (c: Color): SideSummary => {
    const mine = rows.map((r, i) => ({ r, i })).filter((x) => x.r.color === c);
    const counts = Object.fromEntries(MOVE_RATES.map((rate) => [rate, 0])) as Record<MoveRate, number>;
    const classCounts = Object.fromEntries(MOVE_CLASSES.map((cls) => [cls, 0])) as Record<MoveClass, number>;
    for (const { r } of mine) {
      counts[MOVE_BADGE[r.a.classification].rate]++;
      classCounts[r.a.classification]++;
    }

    const errors = mine.filter((x) => ERRORS.has(x.r.a.classification));
    const miss = errors.reduce<(typeof mine)[number] | null>((best, x) => (!best || x.r.loss > best.r.loss ? x : best), null);

    // Ход сразу после ошибки/зевка соперника; «наказал» — если сам ход best/great/brilliant (для титула)
    // или best/excellent/great (для карточки).
    const afterError = mine.filter((x) => x.i > 0 && ERRORS.has(rows[x.i - 1]!.a.classification));
    const brilliantOrGreat =
      mine.find((x) => x.r.a.classification === 'brilliant') ?? mine.find((x) => x.r.a.classification === 'great');
    const punish = afterError
      .filter((x) => x.r.a.classification === 'best' || x.r.a.classification === 'excellent' || x.r.a.classification === 'great')
      .reduce<(typeof mine)[number] | null>(
        (best, x) => (!best || rows[x.i - 1]!.loss > rows[best.i - 1]!.loss ? x : best),
        null,
      );
    const best = brilliantOrGreat ?? punish;

    // Если все ходы стороны были book/forced (нет оценённых ходов), точность не раздувается до 99–100%.
    const hasRatedMoves = mine.some(({ r }) => !EXCLUDED_FROM_ACCURACY.has(r.a.classification));
    const accuracy = hasRatedMoves ? analysis.accuracy[c] : 0;
    const blunders = errors.filter((x) => x.r.a.classification === 'blunder');
    const misses = classCounts.miss;
    const res = outcome(replay.result, c);
    const winPts = curve.map((w) => (c === 'w' ? w : 100 - w));
    let run = 0;
    let longest = 0;
    for (const w of winPts) {
      run = w <= TITLE_RULES.ironDefenseMaxWin ? run + 1 : 0;
      longest = Math.max(longest, run);
    }
    const lostQueen = blunders.some(({ r, i }) => {
      const later = rows[i + 1]?.fenAfter ?? r.fenAfter;
      return queens(later, c) < queens(r.fenBefore, c);
    });
    const punishes = afterError.filter(
      (x) => x.r.a.classification === 'best' || x.r.a.classification === 'great' || x.r.a.classification === 'brilliant',
    ).length;

    let title: TitleId = 'stoic_fighter';
    if (lostQueen || blunders.length >= TITLE_RULES.queenGiverBlunders) title = 'queen_giver';
    else if (misses >= TITLE_RULES.missedChanceMisses) title = 'missed_chance';
    else if (brilliantOrGreat) title = 'spark';
    else if (res === 'win' && winPts.some((w) => w <= TITLE_RULES.phoenixMaxWin)) title = 'phoenix';
    else if (res !== 'loss' && longest >= TITLE_RULES.ironDefensePlies) title = 'iron_defense';
    else if (punishes >= TITLE_RULES.trapMasterPunishes) title = 'trap_master';
    else if (hasRatedMoves && accuracy >= TITLE_RULES.coldStrategistAccuracy && errors.length === 0) title = 'cold_strategist';
    else if (res === 'win' && mine.length <= TITLE_RULES.blitzMaxMoves && accuracy >= TITLE_RULES.blitzAccuracy)
      title = 'blitz_assault';
    else if (res !== 'loss' && errors.length >= TITLE_RULES.adventurerErrors) title = 'daring_adventurer';
    else if (res === 'draw') title = 'diplomat';

    return {
      accuracy,
      counts,
      classCounts,
      mainMiss: miss ? highlight(miss.r) : null,
      bestMove: best ? highlight(best.r) : null,
      title,
    };
  };
  return { w: build('w'), b: build('b') };
}
