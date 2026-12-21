'use client';

import { useEffect } from 'react';
import { ChessBoard } from './ChessBoard';
import type { PieceColor } from './game/boardState';
import { useBoardStore } from './game/boardStore';
import { preloadThemeAssets } from './preloadAssets';
import { useBoardTheme } from './theme';

/**
 * Доска для всех экранов (главная, /ai, /local, /play/<id>): слои «доска» и «фигуры» темы.
 * `orientation` — чья сторона внизу ('w' по умолчанию, 'b' — доска развёрнута на 180°).
 * Позицию и ввод задаёт экран через boardStore; размер — колонка доски в AppShell.
 */
export function GameBoard({ orientation = 'w' }: { orientation?: PieceColor }) {
  const theme = useBoardTheme((s) => s.theme);
  useEffect(() => {
    preloadThemeAssets(theme);
  }, [theme]);
  useEffect(() => {
    useBoardStore.getState().setOrientation(orientation);
  }, [orientation]);
  return <ChessBoard />;
}
