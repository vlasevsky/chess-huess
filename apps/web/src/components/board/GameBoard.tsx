'use client';

import { useEffect, type ReactNode } from 'react';
import { ChessBoard } from './ChessBoard';
import { DemoControls } from './DemoControls';
import type { PieceColor } from './game/boardState';
import { useBoardStore } from './game/boardStore';
import { useAutoplay } from './game/useAutoplay';
import { useBoardTheme } from './theme';

interface GameBoardProps {
  /** demo — витринная партия на главной; play — доской управляет экран игры через boardStore. */
  mode?: 'demo' | 'play';
  /** Чья сторона внизу: 'w' (по умолчанию) — белые, 'b' — доска развёрнута на 180°. */
  orientation?: PieceColor;
  /** Панели партии поверх (режим play). */
  children?: ReactNode;
}

/** Слой «фон»: стол темы под доской. Меняется отдельно от доски и фигур. */
export function BoardBackground() {
  const bg = useBoardTheme((s) => s.theme.background);
  return <div className="board-bg" style={{ background: bg.css, filter: bg.filter }} aria-hidden data-layer={bg.id} />;
}

function Autoplay() {
  useAutoplay();
  return null;
}

/**
 * Доска партии для всех режимов (/ai, /local, /play/<id>, демо на главной): фон, доска и фигуры —
 * три независимых слоя темы (theme.ts). Без WebGL и без постоянного цикла отрисовки.
 */
export function GameBoard({ mode = 'demo', orientation = 'w', children }: GameBoardProps) {
  useEffect(() => {
    useBoardStore.getState().setOrientation(orientation);
  }, [orientation]);

  return (
    <div className={`board-scene ${mode}`} data-testid="board-scene">
      <BoardBackground />
      <div className="board-wrap">
        <ChessBoard />
      </div>
      {mode === 'demo' ? (
        <>
          <Autoplay />
          <DemoControls />
        </>
      ) : (
        children
      )}
    </div>
  );
}
