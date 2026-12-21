// Компактная дебютная книга ECO (CHE-95, на базе линий lichess-org/chess-openings CC0).
// Строится лениво при первом вызове и хранит FEN без счётчиков ходов (4 поля).
import type { FEN, OpeningInfo } from '@chess/contract';
import { createGame } from '../rules';

type OpeningLine = readonly [eco: string, name: string, moves: string];

/** Основные дебюты ECO на русском (порядка 60 популярных линий, < 3 КБ gzip). */
const OPENING_LINES: readonly OpeningLine[] = [
  ['A00', 'Начальный ход', 'b2b3'],
  ['A01', 'Дебют Ларсена', 'b2b3 e7e5'],
  ['A02', 'Дебют Бёрда', 'f2f4'],
  ['A04', 'Дебют Рети', 'g1f3'],
  ['A05', 'Дебют Рети', 'g1f3 g8f6'],
  ['A06', 'Дебют Рети', 'g1f3 d7d5'],
  ['A10', 'Английское начало', 'c2c4'],
  ['A15', 'Английское начало', 'c2c4 g8f6'],
  ['A20', 'Английское начало', 'c2c4 e7e5'],
  ['A40', 'Дебют ферзевой пешки', 'd2d4'],
  ['A45', 'Дебют ферзевой пешки', 'd2d4 g8f6'],
  ['A46', 'Дебют ферзевой пешки', 'd2d4 g8f6 g1f3'],
  ['A60', 'Защита Бенони', 'd2d4 g8f6 c2c4 c7c5 d4d5'],
  ['A80', 'Голландская защита', 'd2d4 f7f5'],
  ['B00', 'Дебют королевской пешки', 'e2e4'],
  ['B01', 'Скандинавская защита', 'e2e4 d7d5'],
  ['B01', 'Скандинавская защита', 'e2e4 d7d5 e4d5 d8d5'],
  ['B02', 'Защита Алехина', 'e2e4 g8f6'],
  ['B02', 'Защита Алехина', 'e2e4 g8f6 e4e5 f6d5'],
  ['B06', 'Современная защита', 'e2e4 g7g6'],
  ['B07', 'Защита Пирца — Уфимцева', 'e2e4 d7d6 d2d4 g8f6 b1c3 g7g6'],
  ['B10', 'Защита Каро-Канн', 'e2e4 c7c6'],
  ['B12', 'Защита Каро-Канн', 'e2e4 c7c6 d2d4 d7d5'],
  ['B13', 'Защита Каро-Канн (разменный вариант)', 'e2e4 c7c6 d2d4 d7d5 e4d5 c6d5'],
  ['B20', 'Сицилианская защита', 'e2e4 c7c5'],
  ['B23', 'Сицилианская защита (закрытый вариант)', 'e2e4 c7c5 b1c3'],
  ['B30', 'Сицилианская защита', 'e2e4 c7c5 g1f3 b8c6'],
  ['B40', 'Сицилианская защита', 'e2e4 c7c5 g1f3 e7e6'],
  ['B50', 'Сицилианская защита', 'e2e4 c7c5 g1f3 d7d6'],
  ['B90', 'Сицилианская защита (вариант Найдорфа)', 'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6'],
  ['C00', 'Французская защита', 'e2e4 e7e6'],
  ['C00', 'Французская защита', 'e2e4 e7e6 d2d4 d7d5'],
  ['C01', 'Французская защита (разменный вариант)', 'e2e4 e7e6 d2d4 d7d5 e4d5 e6d5'],
  ['C02', 'Французская защита (закрытый вариант)', 'e2e4 e7e6 d2d4 d7d5 e4e5'],
  ['C20', 'Открытый дебют', 'e2e4 e7e5'],
  ['C23', 'Дебют слона', 'e2e4 e7e5 f1c4'],
  ['C25', 'Венская партия', 'e2e4 e7e5 b1c3'],
  ['C30', 'Королевский гамбит', 'e2e4 e7e5 f2f4'],
  ['C40', 'Дебют королевского коня', 'e2e4 e7e5 g1f3'],
  ['C41', 'Защита Филидора', 'e2e4 e7e5 g1f3 d7d6'],
  ['C42', 'Русская партия', 'e2e4 e7e5 g1f3 g8f6'],
  ['C42', 'Русская партия', 'e2e4 e7e5 g1f3 g8f6 f3e5 d7d6 e5f3 f6e4'],
  ['C44', 'Дебют королевского коня', 'e2e4 e7e5 g1f3 b8c6'],
  ['C45', 'Шотландская партия', 'e2e4 e7e5 g1f3 b8c6 d2d4 e5d4 f3d4'],
  ['C46', 'Дебют трёх коней', 'e2e4 e7e5 g1f3 b8c6 b1c3'],
  ['C47', 'Дебют четырёх коней', 'e2e4 e7e5 g1f3 b8c6 b1c3 g8f6'],
  ['C50', 'Итальянская партия', 'e2e4 e7e5 g1f3 b8c6 f1c4'],
  ['C50', 'Итальянская партия (тишайшая игра)', 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5'],
  ['C55', 'Защита двух коней', 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6'],
  ['C60', 'Испанская партия', 'e2e4 e7e5 g1f3 b8c6 f1b5'],
  ['C65', 'Испанская партия (берлинская защита)', 'e2e4 e7e5 g1f3 b8c6 f1b5 g8f6'],
  ['C70', 'Испанская партия (защита Морфи)', 'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 f1a4'],
  ['D00', 'Дебют ферзевых пешек', 'd2d4 d7d5'],
  ['D02', 'Лондонская система', 'd2d4 d7d5 c1f4'],
  ['D02', 'Лондонская система', 'd2d4 g8f6 c1f4'],
  ['D06', 'Ферзевый гамбит', 'd2d4 d7d5 c2c4'],
  ['D10', 'Славянская защита', 'd2d4 d7d5 c2c4 c7c6'],
  ['D20', 'Принятый ферзевый гамбит', 'd2d4 d7d5 c2c4 d5c4'],
  ['D30', 'Отказанный ферзевый гамбит', 'd2d4 d7d5 c2c4 e7e6'],
  ['D80', 'Защита Грюнфельда', 'd2d4 g8f6 c2c4 g7g6 b1c3 d7d5'],
  ['E00', 'Каталонское начало', 'd2d4 g8f6 c2c4 e7e6 g2g3'],
  ['E20', 'Защита Нимцовича', 'd2d4 g8f6 c2c4 e7e6 b1c3 f8b4'],
  ['E60', 'Староиндийская защита', 'd2d4 g8f6 c2c4 g7g6'],
  ['E61', 'Староиндийская защита', 'd2d4 g8f6 c2c4 g7g6 b1c3 f8g7'],
];

/** Нормализует FEN к первым 4 полям (расстановка, очередь, рокировки, взятие на проходе). */
export function openingKey(fen: FEN): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

let bookMap: Map<string, OpeningInfo> | null = null;

function getBook(): Map<string, OpeningInfo> {
  if (bookMap) return bookMap;
  const map = new Map<string, OpeningInfo>();
  for (const [eco, name, movesStr] of OPENING_LINES) {
    const g = createGame();
    const ucis = movesStr.split(' ');
    for (let i = 0; i < ucis.length; i++) {
      if (!g.move(ucis[i]!)) break;
      const key = openingKey(g.fen());
      // Конкретная конечная линия перезаписывает общее название, промежуточные не перетирают более точные.
      if (i === ucis.length - 1 || !map.has(key)) {
        map.set(key, { eco, name });
      }
    }
  }
  bookMap = map;
  return map;
}

/** Найти дебют по FEN-позиции (или null, если позиция вне книги). */
export function lookupOpening(fen: FEN): OpeningInfo | null {
  return getBook().get(openingKey(fen)) ?? null;
}

/**
 * Определить дебют и число последовательных книжных полуходов от начальной позиции (CHE-95).
 */
export function detectOpening(fensAfter: readonly FEN[]): { opening: OpeningInfo | null; bookPlies: number } {
  const book = getBook();
  let opening: OpeningInfo | null = null;
  let bookPlies = 0;
  for (let i = 0; i < fensAfter.length; i++) {
    const hit = book.get(openingKey(fensAfter[i]!));
    if (!hit) break;
    opening = hit;
    bookPlies = i + 1;
  }
  return { opening, bookPlies };
}
