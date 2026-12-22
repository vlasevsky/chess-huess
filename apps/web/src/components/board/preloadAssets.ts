import { facePatchUrl } from './ArtFace';
import type { PieceColor, PieceKind } from './game/boardState';
import type { BoardTheme } from './theme';

const COLORS: readonly PieceColor[] = ['w', 'b'];
const KINDS: readonly PieceKind[] = ['k', 'q', 'r', 'b', 'n', 'p'];

/** Держим декодированные Image в памяти на время сессии, чтобы браузер не запрашивал ассеты повторно (CHE-132). */
const preloaded = new Map<string, HTMLImageElement>();

export function preloadImage(url: string): void {
  if (!url || preloaded.has(url) || typeof Image === 'undefined') return;
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  preloaded.set(url, img);
}

/** Предзагрузить все 12 фигур и текстуры текущей темы доски (один раз на URL). */
export function preloadThemeAssets(theme: BoardTheme): void {
  for (const c of COLORS) {
    for (const k of KINDS) {
      preloadImage(theme.pieces.src(c, k));
      preloadImage(facePatchUrl(theme.pieces.id, c, k) ?? '');
    }
  }
  if (theme.board.art) preloadImage(theme.board.art);
  if (theme.board.frame) preloadImage(theme.board.frame);
  preloadImage(theme.board.light);
  preloadImage(theme.board.dark);
}

/** Сброс кеша предзагрузки (только для тестов). */
export function _resetPreloadCache(): void {
  preloaded.clear();
}
