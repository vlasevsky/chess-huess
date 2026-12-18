import type { Color, EndReason, GameResult } from '@chess/contract';

const SIDE: Record<Color, { nom: string; gen: string }> = {
  w: { nom: 'Белые', gen: 'белых' },
  b: { nom: 'Чёрные', gen: 'чёрных' },
};

const WIN_REASON: Partial<Record<EndReason, string>> = { checkmate: 'мат', timeout: 'время' };

const DRAW_REASON: Partial<Record<EndReason, string>> = {
  stalemate: 'пат',
  insufficient_material: 'недостаточно материала',
  threefold: 'троекратное повторение',
  fifty_moves: 'правило 50 ходов',
};

export const sideName = (c: Color) => SIDE[c].nom;

/** Итог партии «Вдвоём» одной строкой: «Победа белых — мат», «Ничья — пат», «Белые сдались». */
export function localResultText(result: GameResult, reason: EndReason | null, flaggedSide: Color | null = null): string {
  const winner: Color | null = result === '1-0' ? 'w' : result === '0-1' ? 'b' : null;
  if (reason === 'resign' && winner) return `${SIDE[winner === 'w' ? 'b' : 'w'].nom} сдались`;
  if (result === '1/2-1/2') {
    if (reason === 'agreement') return 'Ничья по согласию';
    if (reason === 'timeout') {
      const opp = flaggedSide === 'w' ? 'b' : flaggedSide === 'b' ? 'w' : null;
      return opp ? `Ничья — время, у ${SIDE[opp].gen} не хватает фигур для мата` : 'Ничья — время';
    }
    const why = reason ? DRAW_REASON[reason] : undefined;
    return why ? `Ничья — ${why}` : 'Ничья';
  }
  if (!winner) return 'Партия идёт';
  const why = reason ? WIN_REASON[reason] : undefined;
  return why ? `Победа ${SIDE[winner].gen} — ${why}` : `Победа ${SIDE[winner].gen}`;
}

/** Уточнение в вопросе «Сдаться?» на одном экране: сдаётся сторона, чей сейчас ход (CHE-72). */
export const localResignDetail = (turn: Color) =>
  `Сдаются ${SIDE[turn].nom.toLowerCase()}, побеждают ${SIDE[turn === 'w' ? 'b' : 'w'].nom.toLowerCase()}.`;
