// Как класс хода выглядит на экране (CHE-249). Название, знак и цвет — из `MOVE_BADGE`.
import { MOVE_BADGE } from '@chess/chess-core';
import type { MoveClass } from '@chess/contract';
import type { CSSProperties } from 'react';

/** Картинка значка класса. */
export const classIcon = (cls: MoveClass): string => `/assets/badges/${cls}.png?v=2`;

/** Цвет класса: `--rate` — заливка, `--rate-text` — слово и цифры на светлой панели (≥ 4.5:1, если у класса есть такой токен). */
export function classColor(cls: MoveClass): CSSProperties {
  const { color } = MOVE_BADGE[cls];
  return { '--rate': `var(${color})`, '--rate-text': `var(${color}-text, var(${color}))` } as CSSProperties;
}
