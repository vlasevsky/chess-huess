// Модель Game Review (CHE-45, docs/design/review.md): партия для разбора, навигация по ходам,
// подписи итога и главный ход стороны для карточки. Чистые функции, без React.
import { createGame, MOVE_BADGE, nextPly, START_FEN, type MoveBadge, type SideSummary } from '@chess/chess-core';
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

/** Следующая позиция навигации: 0 — начальная позиция, `total` — после последнего хода. */
export function navigate(ply: number, total: number, where: NavTarget): number {
  if (where === 'first') return 0;
  if (where === 'last') return total;
  return Math.max(0, Math.min(total, ply + (where === 'prev' ? -1 : 1)));
}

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

/** Объяснение ошибки и сильнейшее наказание соперника (3–4 полухода для «Показать продолжение»). */
export interface PunishmentInfo {
  /** Красная стрелка ответа соперника на доске. */
  replyArrow: [from: string, to: string];
  /** Первый ответ соперника в SAN. */
  replySan: SAN;
  /** До 4 полуходов продолжения от позиции после ошибки. */
  line: { uci: UCI; san: SAN }[];
  /** Понятное объяснение на русском, почему ход плохой. */
  reason: string;
}

/** Строит объяснение ошибки и линию наказания по оценке следующей позиции (`analysis.moves[ply]`). */
export function punishmentOf(
  p: ReviewPly,
  a: MoveAnalysis | undefined,
  nextA: MoveAnalysis | undefined,
  fmtSan: (san: SAN) => string = (s) => s,
): PunishmentInfo | null {
  if (!a || !ERROR_CLASSES.has(a.classification)) return null;
  const rawLine = nextA?.bestLine?.length ? nextA.bestLine : nextA?.bestMove ? [nextA.bestMove] : [];
  if (rawLine.length === 0) return null;

  const g = createGame(p.fenAfter);
  const line: { uci: UCI; san: SAN }[] = [];
  for (const uci of rawLine.slice(0, 4)) {
    const m = g.move(uci);
    if (!m) break;
    line.push({ uci: m.uci, san: m.san });
  }
  const first = line[0];
  if (!first) return null;

  const from = first.uci.slice(0, 2);
  const to = first.uci.slice(2, 4);
  const replyText = fmtSan(first.san);

  // Определяем, в чью пользу мат (evalAfter со стороны белых).
  const oppMate =
    a.evalAfter.type === 'mate' && ((p.color === 'w' && a.evalAfter.value < 0) || (p.color === 'b' && a.evalAfter.value > 0));

  let reason: string;
  if (first.san.endsWith('#')) {
    reason = `Соперник ставит мат: ${replyText}`;
  } else if (oppMate && a.evalAfter.type === 'mate') {
    const n = Math.abs(a.evalAfter.value);
    const word = n === 1 ? 'ход' : n < 5 ? 'хода' : 'ходов';
    reason = `Ведёт к мату в ${n} ${word} (${replyText})`;
  } else if (first.san.includes('x')) {
    const victim = pieceAtFen(p.fenAfter, to);
    const victimName = victim ? PIECE_ACCUSATIVE[victim] : null;
    if (victimName) {
      reason = to === p.to ? `Под боем: соперник забирает ${victimName} (${replyText})` : `Соперник забирает ${victimName} (${replyText})`;
    } else {
      reason = `Соперник бьёт в ответ: ${replyText}`;
    }
  } else if (first.san.endsWith('+')) {
    reason = `Соперник отвечает шахом: ${replyText}`;
  } else {
    reason = `Сильный ответ соперника: ${replyText}`;
  }

  return {
    replyArrow: [from, to],
    replySan: first.san,
    line,
    reason,
  };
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

/** Краткая подсказка при наведении на бейдж любого из 11 классов (CHE-97 / CHE-103). */
export const CLASS_TOOLTIP: Readonly<Record<MoveClass, string>> = {
  brilliant: 'Блестящий — сильная жертва с сохранением или усилением позиции',
  great: 'Великолепный — единственный ход, удерживающий позицию или перевес',
  best: 'Лучший — сильнейший ход по оценке движка',
  excellent: 'Отличный — сильный ход, почти равный лучшему',
  good: 'Хороший — крепкий ход без серьёзных потерь',
  book: 'Книжный — известный теоретический ход дебюта',
  inaccuracy: 'Неточность — небольшая уступка в оценке',
  mistake: 'Ошибка — заметная потеря позиции',
  miss: 'Промах — упущенная возможность использовать ошибку соперника',
  blunder: 'Зевок — ход, который отдаёт большой перевес',
  forced: 'Вынужденный — единственный легальный ход',
};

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

/** Заголовок карточки: «Победа белых» / «Победа чёрных» / «Ничья». */
export function cardTitle(result: GameResult): string {
  const w = winnerOf(result);
  if (w) return `Победа ${SIDE_GEN[w]}`;
  return result === '1/2-1/2' ? 'Ничья' : 'Партия окончена';
}

/** Причина без «я/соперник» — для карточки, одинаковой у обоих: «Чёрные сдались». */
export function neutralReason(result: GameResult, reason: EndReason | null): string {
  const w = winnerOf(result);
  const loser: Color | null = w ? (w === 'w' ? 'b' : 'w') : null;
  if (reason === 'resign' && loser) return `${capital(SIDE[loser])} сдались`;
  if (reason === 'timeout') return loser ? `У ${SIDE_GEN[loser]} вышло время` : 'Время вышло';
  return (reason && NEUTRAL[reason]) ?? '';
}

/**
 * Строка итога в панели разбора: «**Победа** · соперник сдался». `me` — мой цвет;
 * null — на одном экране или зритель: «Победа белых · чёрные сдались».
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

function capital(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Главный ход стороны на карточке: лучший ход (CHE-41), иначе главный промах, иначе «Без ошибок». */
export interface CardMoment {
  kind: 'best' | 'miss' | 'clean';
  ply: ReviewPly | null;
  badge: MoveBadge | null;
  cls: MoveClass | null;
}

export function cardMoment(summary: SideSummary, plies: readonly ReviewPly[]): CardMoment {
  const h = summary.bestMove ?? summary.mainMiss;
  const ply = h ? plies.find((p) => p.ply === indexOfPly(plies, h.ply, h.san)) ?? null : null;
  if (!h || !ply) return { kind: 'clean', ply: null, badge: null, cls: null };
  return { kind: summary.bestMove ? 'best' : 'miss', ply, badge: MOVE_BADGE[h.classification], cls: h.classification };
}

/**
 * `MoveHighlight.ply` в chess-core — номер полухода по FEN (с учётом номера хода в позиции),
 * у обычной партии совпадает с нашим. Для партии с [FEN] ищем по SAN рядом.
 */
function indexOfPly(plies: readonly ReviewPly[], ply: number, san: SAN): number {
  const direct = plies[ply - 1];
  if (direct && direct.san === san) return ply;
  const offset = plies.length ? nextPly(plies[0]!.fenBefore) - 1 : 0;
  return ply - offset;
}

/** Имя файла карточки: chessberry-2026-12-18.png (дата по местному времени). */
export function cardFileName(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `chessberry-${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}.png`;
}

/**
 * Текст к карточке в системном «Поделиться» (CHE-241). После поражения, на одном экране и в чужой партии
 * текста нет — уходит только картинка.
 */
export function shareText(game: Pick<ReviewGame, 'result' | 'plies'>, me: Color | null, opponent: string): string | null {
  if (!me) return null;
  if (game.result === '1/2-1/2') return `Hard-fought draw on ${SITE_NAME} 🍓♟ Rematch? ${SITE_DOMAIN}`;
  if (winnerOf(game.result) !== me) return null;
  const moves = Math.ceil(game.plies.length / 2);
  return `I just beat ${opponent} in ${moves} moves on ${SITE_NAME} 🍓♟ Think you can beat me? ${SITE_DOMAIN}`;
}

/** «28-й ход» — подпись конца графика. */
export function lastMoveCaption(plies: number): string {
  return `${Math.ceil(plies / 2)}-й ход`;
}
