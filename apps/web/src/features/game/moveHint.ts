import type { PieceInfo } from '@chess/chess-core';
import type { Color } from '@chess/contract';
import { useBoardStore } from '@/components/board/game/boardStore';
import type { ClickResult, Refusal } from '@/features/online/moveInput';

/** Подсказка, почему хода не будет (CHE-282). Только правило: ни лучших ходов, ни решения задачи. */

const WHO: Record<PieceInfo['kind'], string> = { k: 'Король', q: 'Ферзь', r: 'Ладья', b: 'Слон', n: 'Конь', p: 'Пешка' };
const WHOM: Record<PieceInfo['kind'], string> = { k: 'Королю', q: 'Ферзю', r: 'Ладье', b: 'Слону', n: 'Коню', p: 'Пешке' };

/** `both` — чья очередь на доске, где игрок ходит за обе стороны: чужих фигур там нет. */
export function refusalText(refusal: Refusal, both?: Color): string {
  switch (refusal.reason) {
    case 'square':
      return 'Этой фигурой сюда нельзя';
    case 'check':
      return 'Так король останется под шахом';
    case 'exposed':
      return 'Так король попадёт под шах';
    case 'theirs':
      return both ? `Сейчас ход ${both === 'w' ? 'белых' : 'чёрных'}` : 'Это фигура соперника';
    case 'wait':
      return 'Сейчас ход соперника';
    case 'stuck':
      return `${WHOM[refusal.kind]} ${refusal.square} некуда ходить`;
    case 'helpless':
      return `${WHO[refusal.kind]} ${refusal.square} не спасёт от шаха`;
    case 'pinned':
      return `${WHO[refusal.kind]} ${refusal.square} прикрывает короля`;
  }
}

/** Результат нажатия — на доску: выбор и подсказка, если хода не будет. */
export function applyClick(result: ClickResult, both?: Color) {
  const board = useBoardStore.getState();
  board.setInput(result.input);
  board.setHint(result.kind === 'reject' ? refusalText(result.refusal, both) : null);
}
