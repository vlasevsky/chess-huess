// Карточка итогов (CHE-233, docs/design/review.md): от чьего она лица и какой перевес назвать. Чистые функции.
import type { Color, EndReason, FEN, GameResult } from '@chess/contract';
import { PIECE_VALUES, type CapturedPiece, type SideSummary } from '@chess/chess-core';
import { movesMeta } from '@/components/game/Match';
import type { ReviewGame } from './model';

/** Перевес в материале и в точности, с которого о нём пишем. */
const MATERIAL_MIN = 3;
const ACCURACY_MIN = 10;

/** Монстр, у которого корона уже нарисована: вторую не надеваем. */
const CROWNED_AVATAR = 8;

/**
 * Чья карточка: победитель; при ничьей — тот, кто делится, а на одном экране (`me` = null) — оба.
 * null — карточки нет: `me` проиграл или партия не доиграна.
 */
export function cardSubject(result: GameResult, me: Color | null): Color | 'both' | null {
  if (result === '1/2-1/2') return me ?? 'both';
  if (result === '*') return null;
  const winner: Color = result === '1-0' ? 'w' : 'b';
  return me && me !== winner ? null : winner;
}

export const needsCrown = (avatar: unknown): boolean => avatar !== CROWNED_AVATAR;

/** Полные ходы партии: 45 полуходов — 23 хода. */
export const fullMoves = (plies: number): number => Math.ceil(plies / 2);

/** Точность стороны; null — оценённых ходов нет (одни книжные и вынужденные), chess-core отдаёт за них 0. */
export function cardAccuracy({ accuracy, classCounts }: Pick<SideSummary, 'accuracy' | 'classCounts'>): number | null {
  const total = Object.values(classCounts).reduce((sum, n) => sum + n, 0);
  return total > classCounts.book + classCounts.forced ? accuracy : null;
}

/** На сколько фигур каждого вида у стороны больше, чем у соперника. */
function pieceDiff(fen: FEN, side: Color): Record<CapturedPiece, number> {
  const diff = { p: 0, n: 0, b: 0, r: 0, q: 0 };
  for (const ch of fen.split(' ')[0] ?? '') {
    const kind = ch.toLowerCase();
    if (kind in diff) diff[kind as CapturedPiece] += (ch === kind) === (side === 'b') ? 1 : -1;
  }
  return diff;
}

/**
 * Перевес победителя одной строкой, первое подходящее. Сравнения — только в его пользу: если проигравший
 * сильнее по материалу или точности, этого числа на карточке нет.
 */
export function advantageText(
  game: Pick<ReviewGame, 'plies' | 'initialFen'> & { endReason: EndReason | null },
  winner: Color,
  accuracy: Record<Color, number | null>,
): string {
  const moves = fullMoves(game.plies.length);
  if (game.endReason === 'checkmate') return `Мат на ${moves}-м ходу`;

  const diff = pieceDiff(game.plies.at(-1)?.fenAfter ?? game.initialFen, winner);
  const kinds = Object.keys(diff) as CapturedPiece[];
  if (diff.q === 1 && kinds.every((k) => k === 'q' || diff[k] === 0)) return 'Лишний ферзь';
  const points = kinds.reduce((sum, k) => sum + diff[k] * PIECE_VALUES[k], 0);
  if (points >= MATERIAL_MIN) return `+${points} — перевес в материале`;

  // Сравниваем целые: ровно те числа, которые будут на картинке.
  const [mine, theirs] = [accuracy[winner], accuracy[winner === 'w' ? 'b' : 'w']];
  if (mine !== null && theirs !== null && Math.round(mine) - Math.round(theirs) >= ACCURACY_MIN) {
    return `Точность ${Math.round(mine)}% против ${Math.round(theirs)}%`;
  }

  return `Победа за ${movesMeta(game.plies.length)}`;
}

/** Контроль из строки «28 ходов · 5+0»: число ходов на карточке стоит отдельно. */
export const controlOf = (meta: string): string => meta.split(' · ').slice(1).join(' · ').toLowerCase();
