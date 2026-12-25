import type { NotationStyle } from '@chess/contract';

/** Стиль нотации ходов (CHE-87): значки фигур (по умолчанию) или русские буквы. */
export type { NotationStyle };

const FIGURINE: Readonly<Record<string, string>> = {
  K: '♔',
  Q: '♕',
  R: '♖',
  B: '♗',
  N: '♘',
};

const RU: Readonly<Record<string, string>> = {
  K: 'Кр',
  Q: 'Ф',
  R: 'Л',
  B: 'С',
  N: 'К',
};

/**
 * Переводит SAN с латинскими буквами фигур (Nf3, Qxe5+, e8=Q) в значки фигур (♘f3, ♕xe5+, e8=♕)
 * или русские буквы (Кf3, Фxe5+, e8=Ф). Рокировка (O-O, O-O-O) и ходы пешек остаются без изменений.
 */
export function formatSan(san: string, style: NotationStyle = 'figurine'): string {
  if (!san || san.startsWith('O-O')) return san;
  const map = style === 'ru' ? RU : FIGURINE;
  let out = san;
  const first = out[0];
  if (first && first in map) out = map[first] + out.slice(1);
  return out.replace(/=([QRBN])/g, (_, p: string) => `=${map[p] ?? p}`);
}
