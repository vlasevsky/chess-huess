// Модель Game Review (CHE-45, docs/design/review.md): партия для разбора, навигация по ходам,
// подписи итога. Чистые функции, без React.
import { createGame, MOVE_BADGE, START_FEN, type MoveBadge } from '@chess/chess-core';
import type { Analysis, Color, EndReason, FEN, GameResult, MoveAnalysis, MoveClass, SAN, UCI } from '@chess/contract';
import { SITE_DOMAIN, SITE_NAME } from '@/features/about/brand';

export interface ReviewPly {
  /** Номер полухода в партии, 1.. */
  ply: number;
  color: Color;
  san: SAN;
  uci: UCI;
  from: string;
  to: string;
  /** «22.» у белых, «22…» у чёрных. */
  no: string;
  fenBefore: FEN;
  fenAfter: FEN;
}

/** Законченная партия, которую разбираем: ходы, PGN для `analyzeGame` и итог. */
export interface ReviewGame {
  /** Ключ партии: смена ключа — новый разбор. */
  key: string;
  initialFen: FEN;
  plies: ReviewPly[];
  pgn: string;
  result: GameResult;
  endReason: EndReason | null;
}

/** Партия для разбора из ходов в UCI. Нелегальный ход обрывает список (на него разбора нет). */
export function buildReviewGame(
  key: string,
  ucis: readonly UCI[],
  result: GameResult,
  endReason: EndReason | null,
  initialFen: FEN = START_FEN,
): ReviewGame {
  const rules = createGame(initialFen);
  const plies: ReviewPly[] = [];
  for (const uci of ucis) {
    const fenBefore = rules.fen();
    const color = rules.turn();
    const fullmove = fenBefore.split(' ')[5] ?? '1';
    const m = rules.move(uci);
    if (!m) break;
    plies.push({
      ply: plies.length + 1,
      color,
      san: m.san,
      uci: m.uci,
      from: m.uci.slice(0, 2),
      to: m.uci.slice(2, 4),
      no: `${fullmove}${color === 'w' ? '.' : '…'}`,
      fenBefore,
      fenAfter: rules.fen(),
    });
  }
  // Результат — в заголовке: summarizeGame берёт из него сдачу и время (README chess-core).
  const pgn = `[Result "${result}"]\n${rules.pgn()}`;
  return { key, initialFen, plies, pgn, result, endReason };
}

/** Разбор есть со 2-го хода партии (≥ 3 полуходов, обе стороны сделали ход; CHE-117). */
export function canReview(plies: readonly { color: Color }[]): boolean {
  let w = 0;
  let b = 0;
  for (const p of plies) {
    if (p.color === 'w') w++;
    else b++;
  }
  return w >= 1 && b >= 1 && plies.length >= 3;
}

export type NavTarget = 'first' | 'prev' | 'next' | 'last';

const KEYS: Readonly<Record<string, NavTarget>> = { ArrowLeft: 'prev', ArrowRight: 'next', Home: 'first', End: 'last' };

/** Клавиша навигации: ← → — ход назад/вперёд, Home/End — к началу и концу. */
export function navKey(e: { key: string; altKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean }): NavTarget | null {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return null;
  return KEYS[e.key] ?? null;
}

/** Ход движка в SAN из позиции до хода; нелегальный или пустой — null. */
export function sanOf(fen: FEN, uci: UCI): SAN | null {
  if (!uci) return null;
  return createGame(fen).legalMoves().find((m) => m.uci === uci)?.san ?? null;
}

/** Что показать на доске и в блоке «Текущий ход» для полухода с оценкой. */
export interface PlyVerdict {
  classification: MoveClass;
  badge: MoveBadge;
  /** Стрелка лучшего хода; null — сыгран лучший ход. */
  arrow: [from: string, to: string] | null;
  bestSan: SAN | null;
}

/** Классы, для которых стрелка лучшего хода не рисуется (CHE-101). */
const NO_ARROW_CLASSES: ReadonlySet<MoveClass> = new Set(['best', 'brilliant', 'great', 'book', 'forced']);
const ERROR_CLASSES: ReadonlySet<MoveClass> = new Set(['inaccuracy', 'mistake', 'miss', 'blunder']);

/** Фигура на клетке FEN (нижний регистр: p, n, b, r, q, k) или null. */
function pieceAtFen(fen: FEN, sq: string): string | null {
  const board = fen.split(' ')[0];
  if (!board || sq.length < 2) return null;
  const file = sq.charCodeAt(0) - 97;
  const rank = 8 - Number(sq[1]);
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  const row = board.split('/')[rank];
  if (!row) return null;
  let col = 0;
  for (const ch of row) {
    const n = Number(ch);
    if (n >= 1 && n <= 8) {
      col += n;
    } else {
      if (col === file) return ch.toLowerCase();
      col += 1;
    }
  }
  return null;
}

const PIECE_ACCUSATIVE: Record<string, string> = {
  q: 'ферзя',
  r: 'ладью',
  b: 'слона',
  n: 'коня',
  p: 'пешку',
};

const PIECE_NOMINATIVE: Record<string, string> = {
  q: 'ферзь',
  r: 'ладья',
  b: 'слон',
  n: 'конь',
  p: 'пешка',
};

const PIECE_VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** Баланс материала на доске FEN со стороны `side` (в пешках). */
function materialFor(fen: FEN, side: Color): number {
  const board = fen.split(' ')[0] ?? '';
  let sum = 0;
  for (const ch of board) {
    const lower = ch.toLowerCase();
    const val = PIECE_VALUE[lower];
    if (!val) continue;
    const isWhite = ch !== lower;
    sum += (side === 'w' ? isWhite : !isWhite) ? val : -val;
  }
  return sum;
}

/** Извлекает превращённую фигуру из SAN (`e8=Q+` → `'q'`). */
function promotedPiece(san: SAN): string | null {
  const m = san.match(/=([QRBN])/);
  return m ? m[1]!.toLowerCase() : null;
}

/**
 * Проигрывает линию движка от `fen`, возвращая изменение материала стороны `side`
 * (положительное — потеря материала этой стороной) и жертву 3-го полухода линии (если это взятие).
 */
function lineMaterialImpact(fen: FEN, line: readonly { uci: UCI; san: SAN }[], side: Color): { loss: number; secondHitPiece: string | null } {
  const g = createGame(fen);
  const startMat = materialFor(fen, side);
  let secondHitPiece: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const step = line[i]!;
    const before = g.fen();
    if (i === 2 && step.san.includes('x')) {
      secondHitPiece = pieceAtFen(before, step.uci.slice(2, 4)) ?? 'p';
    }
    if (!g.move(step.uci)) break;
  }
  return { loss: startMat - materialFor(g.fen(), side), secondHitPiece };
}

/** Объяснение ошибки и сильнейшее наказание соперника (3–4 полухода для «Показать продолжение»). */
export interface PunishmentInfo {
  /** Красная стрелка ответа соперника на доске. */
  replyArrow: [from: string, to: string];
  /** Первый ответ соперника в SAN. */
  replySan: SAN;
  /** До 4 полуходов продолжения от позиции после ошибки. */
  line: { uci: UCI; san: SAN }[];
  /** Чем отвечают; `quiet` — тихий ход, без мата, взятия и шаха. */
  kind: 'mate' | 'capture' | 'check' | 'quiet';
  /** Понятное объяснение на русском, почему ход плохой. */
  reason: string;
}

/** Линия движка из позиции: до 4 полуходов, обрывается на нелегальном. */
export function lineOf(fen: FEN, ucis: readonly UCI[]): { uci: UCI; san: SAN }[] {
  const g = createGame(fen);
  const line: { uci: UCI; san: SAN }[] = [];
  for (const uci of ucis.slice(0, 4)) {
    const m = g.move(uci);
    if (!m) break;
    line.push({ uci: m.uci, san: m.san });
  }
  return line;
}

/** Продолжение лучшего хода от позиции перед ходом. */
export function betterLineOf(p: ReviewPly, a: MoveAnalysis | undefined): { uci: UCI; san: SAN }[] {
  if (!a) return [];
  return lineOf(p.fenBefore, a.bestLine[0] === a.bestMove ? a.bestLine : [a.bestMove]);
}

/**
 * Оценка позиции после полухода `ply` (для расчёта шага «Чем накажут»): берёт следующий полуход `ply + 1`,
 * а для последнего полухода партии — `analysis.finalBestLine` (CHE-300: зевок перед сдачей/флагом).
 */
export function replyAnalysisAfter(
  analysis: Analysis | null,
  ply: number,
): Pick<MoveAnalysis, 'bestMove' | 'bestLine'> | undefined {
  const nextA = analysisAt(analysis, ply + 1);
  if (nextA) return nextA;
  if (analysis && ply === analysis.moves.length && analysis.finalBestLine && analysis.finalBestLine.length > 0) {
    return { bestMove: analysis.finalBestLine[0]!, bestLine: analysis.finalBestLine };
  }
  return undefined;
}

/**
 * Строит объяснение ошибки и линию наказания по оценке следующей позиции (`analysis.moves[ply]` или `finalBestLine`).
 * `mine` — наказать могу я: ошибся соперник того, кто смотрит разбор.
 */
export function punishmentOf(
  p: ReviewPly,
  a: MoveAnalysis | undefined,
  nextA: Pick<MoveAnalysis, 'bestMove' | 'bestLine'> | undefined,
  fmtSan: (san: SAN) => string = (s) => s,
  mine = false,
): PunishmentInfo | null {
  if (!a || !ERROR_CLASSES.has(a.classification)) return null;
  const rawLine = nextA?.bestLine?.length ? nextA.bestLine : nextA?.bestMove ? [nextA.bestMove] : [];
  if (rawLine.length === 0) return null;

  const line = lineOf(p.fenAfter, rawLine);
  const first = line[0];
  if (!first) return null;

  const from = first.uci.slice(0, 2);
  const to = first.uci.slice(2, 4);
  const replyText = fmtSan(first.san);

  // Определяем, в чью пользу мат (evalAfter со стороны белых).
  const oppMate =
    a.evalAfter.type === 'mate' && ((p.color === 'w' && a.evalAfter.value < 0) || (p.color === 'b' && a.evalAfter.value > 0));
  const promo = promotedPiece(first.san);
  const impact = line.length >= 3 ? lineMaterialImpact(p.fenAfter, line, p.color) : null;

  let reason: string;
  let kind: PunishmentInfo['kind'] = 'quiet';
  if (first.san.endsWith('#')) {
    kind = 'mate';
    reason = mine ? `Можно поставить мат: ${replyText}` : `Соперник ставит мат: ${replyText}`;
  } else if (oppMate && a.evalAfter.type === 'mate') {
    kind = 'mate';
    const n = Math.abs(a.evalAfter.value);
    reason = `Ведёт к мату в ${movesText(n)} (${replyText})`;
  } else if (promo && PIECE_ACCUSATIVE[promo]) {
    kind = 'capture';
    const promoName = PIECE_ACCUSATIVE[promo]!;
    reason = mine ? `Можно провести ${promoName} (${replyText})` : `Соперник проводит ${promoName} (${replyText})`;
  } else if (first.san.includes('x')) {
    kind = 'capture';
    // Пустая целевая клетка при взятии — взятие на проходе (всегда пешка).
    const victim = pieceAtFen(p.fenAfter, to) ?? 'p';
    const victimName = PIECE_ACCUSATIVE[victim];
    if (victimName) {
      if (mine) reason = `Можно забрать ${victimName} (${replyText})`;
      else reason = to === p.to ? `Под боем: соперник забирает ${victimName} (${replyText})` : `Соперник забирает ${victimName} (${replyText})`;
    } else {
      reason = mine ? `Можно побить в ответ: ${replyText}` : `Соперник бьёт в ответ: ${replyText}`;
    }
  } else if (first.san.endsWith('+')) {
    kind = 'check';
    if (impact && impact.loss >= 3 && impact.secondHitPiece && PIECE_ACCUSATIVE[impact.secondHitPiece]) {
      const victimName = PIECE_ACCUSATIVE[impact.secondHitPiece]!;
      reason = mine ? `Шах ${replyText} выигрывает ${victimName}` : `Соперник даёт шах ${replyText} и выигрывает ${victimName}`;
    } else {
      reason = mine ? `Можно ответить шахом: ${replyText}` : `Соперник отвечает шахом: ${replyText}`;
    }
  } else if (impact && impact.loss >= 3 && impact.secondHitPiece && PIECE_ACCUSATIVE[impact.secondHitPiece] && PIECE_NOMINATIVE[impact.secondHitPiece]) {
    kind = 'capture';
    reason = mine
      ? `После ${replyText} соперник теряет ${PIECE_ACCUSATIVE[impact.secondHitPiece]!}`
      : `После ${replyText} теряется ${PIECE_NOMINATIVE[impact.secondHitPiece]!}`;
  } else {
    reason = mine ? `Сильный ответ: ${replyText}` : `Сильный ответ соперника: ${replyText}`;
  }

  return {
    replyArrow: [from, to],
    replySan: first.san,
    line,
    kind,
    reason,
  };
}

/**
 * Один подтверждённый вывод, почему рекомендованный ход был сильнее (CHE-291).
 * Возвращает null, если по фактической линии анализа нет надёжного конкретного мотива.
 */
export function betterNoteOf(p: ReviewPly, a: MoveAnalysis | undefined): string | null {
  if (!a || !ERROR_CLASSES.has(a.classification)) return null;
  const hadMate =
    a.evalBefore.type === 'mate' && ((p.color === 'w' && a.evalBefore.value > 0) || (p.color === 'b' && a.evalBefore.value < 0));
  const stillMate =
    a.evalAfter.type === 'mate' && ((p.color === 'w' && a.evalAfter.value > 0) || (p.color === 'b' && a.evalAfter.value < 0));
  const bestLine = betterLineOf(p, a);
  const first = bestLine[0];
  if (hadMate && !stillMate && a.evalBefore.type === 'mate') {
    if (first?.san.endsWith('#') || Math.abs(a.evalBefore.value) === 1) return 'Был мат в 1 ход';
    const n = Math.abs(a.evalBefore.value);
    return `Был форсированный мат в ${movesText(n)}`;
  }
  if (!first) return null;
  const promo = promotedPiece(first.san);
  if (promo && PIECE_ACCUSATIVE[promo]) {
    return `Можно было провести ${PIECE_ACCUSATIVE[promo]!}`;
  }
  if (a.classification === 'miss' && first.san.includes('x')) {
    const oppColor: Color = p.color === 'w' ? 'b' : 'w';
    const { loss: oppLoss } = lineMaterialImpact(p.fenBefore, bestLine, oppColor);
    if (oppLoss >= 2) {
      const victim = pieceAtFen(p.fenBefore, first.uci.slice(2, 4)) ?? 'p';
      if (PIECE_ACCUSATIVE[victim]) return `Можно было выиграть ${PIECE_ACCUSATIVE[victim]!}`;
    }
  }
  return null;
}

export function plyVerdict(p: ReviewPly, a: MoveAnalysis | undefined): PlyVerdict | null {
  if (!a) return null;
  const badge = MOVE_BADGE[a.classification];
  const showArrow = !NO_ARROW_CLASSES.has(a.classification) && a.bestMove && a.bestMove !== p.uci;
  const best = showArrow ? a.bestMove : null;
  return {
    classification: a.classification,
    badge,
    arrow: best ? [best.slice(0, 2), best.slice(2, 4)] : null,
    bestSan: best ? sanOf(p.fenBefore, best) : null,
  };
}

/** Пояснения для каждого из 11 классов ходов (CHE-103: детерминированные шаблоны без LLM). */
export const CLASS_EXPLANATION: Readonly<Record<MoveClass, string>> = {
  brilliant: 'Сильная жертва, ведущая к перевесу',
  great: 'Единственный сильный ход в сложной позиции',
  best: 'Лучший ход в позиции',
  excellent: 'Сильный ход, почти без потери оценки',
  good: 'Ход по плану',
  book: 'Теоретический дебютный ход',
  inaccuracy: 'Небольшая неточность, был ход точнее',
  mistake: 'Ошибка: соперник получил перевес',
  miss: 'Упущенная возможность наказать соперника',
  blunder: 'Грубый зевок, резко ухудшающий позицию',
  forced: 'Единственный возможный ход в позиции',
};

/** Смысл класса в подсказке. */
const CLASS_MEANING: Readonly<Record<MoveClass, string>> = {
  brilliant: 'сильная жертва с сохранением или усилением позиции',
  great: 'единственный ход, удерживающий позицию или перевес',
  best: 'сильнейший ход по оценке движка',
  excellent: 'сильный ход, почти равный лучшему',
  good: 'крепкий ход без серьёзных потерь',
  book: 'известный теоретический ход дебюта',
  inaccuracy: 'небольшая уступка в оценке',
  mistake: 'заметная потеря позиции',
  miss: 'упущенная возможность использовать ошибку соперника',
  blunder: 'ход, который отдаёт большой перевес',
  forced: 'единственный легальный ход',
};

/** Краткая подсказка при наведении на бейдж любого из 11 классов (CHE-97 / CHE-103). */
export const classTooltip = (cls: MoveClass): string => `${MOVE_BADGE[cls].label} — ${CLASS_MEANING[cls]}`;

/** Вторая строка блока «Текущий ход» (CHE-103): точное пояснение по классу хода. */
export function verdictNote(v: PlyVerdict): string {
  return CLASS_EXPLANATION[v.classification];
}

/** Разбор для полухода `ply` (1..); разбор идёт по порядку, поэтому индекс — ply − 1. */
export function analysisAt(analysis: Analysis | null, ply: number): MoveAnalysis | undefined {
  return analysis?.moves[ply - 1];
}

/** Точка графика — ключевой момент: «22… Qb3 — Зевок». */
export function momentLabel(p: ReviewPly, badge: MoveBadge): string {
  return `${p.no} ${p.san} — ${badge.label}`;
}

const SIDE = { w: 'белые', b: 'чёрные' } as const;
const SIDE_GEN = { w: 'белых', b: 'чёрных' } as const;
const NEUTRAL: Partial<Record<EndReason, string>> = {
  checkmate: 'Мат',
  stalemate: 'Пат',
  insufficient_material: 'Недостаточно материала',
  threefold: 'Троекратное повторение',
  fifty_moves: 'Правило 50 ходов',
  agreement: 'Ничья по согласию',
};

function winnerOf(result: GameResult): Color | null {
  return result === '1-0' ? 'w' : result === '0-1' ? 'b' : null;
}

/** Причина без «я/соперник»: «Чёрные сдались». */
function neutralReason(result: GameResult, reason: EndReason | null): string {
  const w = winnerOf(result);
  const loser: Color | null = w ? (w === 'w' ? 'b' : 'w') : null;
  if (reason === 'resign' && loser) return `${capital(SIDE[loser])} сдались`;
  if (reason === 'timeout') return loser ? `У ${SIDE_GEN[loser]} вышло время` : 'Время вышло';
  return (reason && NEUTRAL[reason]) ?? '';
}

/**
 * Строка итога в панели разбора: «**Победа** · соперник сдался». `me` — мой цвет;
 * null — зритель: «Победа белых · чёрные сдались».
 */
export function reviewHeadline(result: GameResult, reason: EndReason | null, me: Color | null): { lead: string; reason: string } {
  const w = winnerOf(result);
  const lead = !w ? (result === '1/2-1/2' ? 'Ничья' : 'Партия окончена') : me ? (w === me ? 'Победа' : 'Поражение') : `Победа ${SIDE_GEN[w]}`;
  const loser: Color | null = w ? (w === 'w' ? 'b' : 'w') : null;
  let why = neutralReason(result, reason).toLowerCase();
  if (me && loser && reason === 'resign') why = loser === me ? 'вы сдались' : 'соперник сдался';
  if (me && loser && reason === 'timeout') why = loser === me ? 'у вас вышло время' : 'у соперника вышло время';
  if (result === '1/2-1/2' && reason === 'agreement') why = 'по согласию';
  return { lead, reason: why };
}

export function capital(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Имя файла карточки: chessberry-2026-12-18.png (дата по местному времени). */
export function cardFileName(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `chessberry-${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}.png`;
}

const plural = new Intl.PluralRules('ru');
const MOVES: Partial<Record<Intl.LDMLPluralRule, string>> = { one: 'ход', few: 'хода' };
/** Слово под число ходов: 1 ход, 2 хода, 5 ходов, 21 ход. */
export const movesWord = (n: number): string => MOVES[plural.select(n)] ?? 'ходов';
const movesText = (n: number): string => `${n} ${movesWord(n)}`;

/**
 * Текст к карточке в системном «Поделиться» (CHE-241). После поражения и в чужой партии
 * текста нет — уходит только картинка. `opponent` — в творительном падеже: «над Пупсиком».
 */
export function shareText(game: Pick<ReviewGame, 'result' | 'plies'>, me: Color | null, opponent: string): string | null {
  if (!me) return null;
  if (game.result === '1/2-1/2') return `Ничья. Сыграем ещё? ${SITE_DOMAIN}`;
  if (winnerOf(game.result) !== me) return null;
  const moves = Math.ceil(game.plies.length / 2);
  return `Победа над ${opponent} за ${movesText(moves)} на ${SITE_NAME} 🍓♟ Сыграем? ${SITE_DOMAIN}`;
}
