import { expect, it } from 'vitest';
import { movesMeta } from '@/components/game/Match';
import { movesWord } from '@/features/review/model';
import { brainsText } from './brainsText';

it.each([
  [0, '0 мозгов', '0 ходов'],
  [1, '1 мозг', '1 ход'],
  [2, '2 мозга', '2 хода'],
  [5, '5 мозгов', '5 ходов'],
  [11, '11 мозгов', '11 ходов'],
  [21, '21 мозг', '21 ход'],
  [22, '22 мозга', '22 хода'],
  [111, '111 мозгов', '111 ходов'],
])('мозги и ходы склоняются: %i (CHE-276)', (n, brains, moves) => {
  expect(brainsText(n).replace('\u00a0', ' ')).toBe(brains);
  expect(movesMeta(n * 2)).toBe(moves);
  expect(`${n} ${movesWord(n)}`).toBe(moves);
});
