'use client';

import { useEffect } from 'react';
import { useSettings } from '@/features/settings/settingsStore';
import { ChessBoard } from './ChessBoard';
import type { PieceColor } from './game/boardState';
import { useBoardStore } from './game/boardStore';
import { preloadThemeAssets } from './preloadAssets';
import { PIECE_SETS, useBoardTheme } from './theme';

/**
 * Доска для всех экранов (главная, /ai, /local, /play/<id>): слои «доска» и «фигуры» темы.
 * `orientation` — чья сторона внизу ('w' по умолчанию, 'b' — доска развёрнута на 180°).
 * Позицию и ввод задаёт экран через boardStore; размер — колонка доски в AppShell.
 */
export function GameBoard({ orientation = 'w' }: { orientation?: PieceColor }) {
  const theme = useBoardTheme((s) => s.theme);
  const pieceSet = useSettings((s) => s.pieceSet);
  useEffect(() => {
    const next = PIECE_SETS[pieceSet] ?? PIECE_SETS['master-hall'];
    if (useBoardTheme.getState().theme.pieces.id !== next.id) {
      useBoardTheme.getState().setLayer('pieces', next);
    }
  }, [pieceSet]);
  useEffect(() => {
    preloadThemeAssets(theme);
  }, [theme]);
  useEffect(() => {
    useBoardStore.getState().setOrientation(orientation);
  }, [orientation]);
  return <ChessBoard />;
}
