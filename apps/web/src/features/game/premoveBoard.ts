import type { ChessGame } from '@chess/chess-core';
import type { Color } from '@chess/contract';
import { useBoardStore } from '@/components/board/game/boardStore';
import { clearDropped } from '@/components/board/game/drop';
import { useSettings } from '@/features/settings/settingsStore';
import { refusalText } from './moveHint';
import { clickPremove, resolvePremove } from './premove';

/**
 * Связка предходов с доской (CHE-62) для режимов «Против ИИ» и «Онлайн».
 * На свободной доске не используется: там чужой очереди нет.
 */

/** Предходы включены в настройках. */
export const premovesEnabled = () => useSettings.getState().premoves;

/**
 * Клик (или бросок фигуры) по клетке во время чужого хода. `drop` — бросили туда, куда фигура не ходит:
 * выбор остаётся. Нажатие на чужую фигуру без выбора и предхода объясняет, что очередь соперника (CHE-282).
 */
export function premoveClick(fen: string, color: Color, square: string, drop = false) {
  const board = useBoardStore.getState();
  if (drop) {
    board.setHint(refusalText({ reason: 'square' }));
    return;
  }
  const idle = !board.input.selected && !board.premove;
  const current = board.input.premove ? board.input : { selected: null, targets: [] };
  const r = clickPremove(fen, color, current, board.premove, square);
  board.setInput(r.input.selected ? { ...r.input, premove: true } : { selected: null, targets: [] });
  board.setPremove(r.premove);
  const occupied = board.pieces.some((p) => p.square === square);
  board.setHint(idle && !r.input.selected && occupied ? refusalText({ reason: 'wait' }) : null);
  // Брошенная мышью фигура не садится на цель предхода: остаётся на своей клетке до исполнения.
  if (board.held) board.setHeld(null);
  clearDropped();
}

/**
 * Очередь дошла до игрока: забрать предход и вернуть его UCI, если он ещё легален.
 * Нелегальный тихо сбрасывается. Выключенные в настройках предходы не исполняются.
 */
export function takePremove(game: ChessGame): string | null {
  const board = useBoardStore.getState();
  const premove = board.premove;
  if (!premove) return null;
  board.setPremove(null);
  if (!premovesEnabled()) return null;
  return resolvePremove(game, premove);
}

/** Сбросить предход и выбор под него (конец партии, выключили настройку). */
export function clearPremove() {
  useBoardStore.getState().cancelPremove();
}
