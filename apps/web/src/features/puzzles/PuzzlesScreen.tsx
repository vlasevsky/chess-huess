'use client';

import { createGame } from '@chess/chess-core';
import Link from 'next/link';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { GameBoard } from '@/components/board/GameBoard';
import { applyUci, initialPieces } from '@/components/board/game/boardState';
import { useBoardStore } from '@/components/board/game/boardStore';
import { AppShell, PanelBody, PanelFoot } from '@/components/layout/AppShell';
import { BackIcon } from '@/components/ui/icons';
import { formatSan } from '@/features/game/notation';
import { clickSquare, EMPTY_INPUT } from '@/features/online/moveInput';
import { useSettings } from '@/features/settings/settingsStore';
import {
  getPuzzlesSnapshot,
  getServerPuzzlesSnapshot,
  markPuzzleSolved,
  subscribePuzzles,
  type UserPuzzle,
} from './puzzleStore';

/** Преобразует FEN в массив BoardPiece для отображения произвольной позиции задачи на 2D-доске. */
function piecesFromFen(fen: string, generation: number) {
  const rows = fen.split(' ')[0]?.split('/') ?? [];
  const pieces = initialPieces(generation).slice(0, 0);
  const files = 'abcdefgh';
  let seq = 0;
  for (let r = 0; r < rows.length; r++) {
    let col = 0;
    for (const ch of rows[r]!) {
      const n = Number(ch);
      if (n >= 1 && n <= 8) {
        col += n;
      } else {
        const color = ch === ch.toUpperCase() ? 'w' : 'b';
        const kind = ch.toLowerCase() as 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
        const sq = `${files[col]}${8 - r}`;
        pieces.push({ id: `pz-${generation}-${seq++}`, color, kind, square: sq });
        col += 1;
      }
    }
  }
  return pieces;
}

/** Экран «Мои задачи»: решение тактических задач из собственных зевков и ошибок. */
export function PuzzlesScreen() {
  const puzzles = useSyncExternalStore(subscribePuzzles, getPuzzlesSnapshot, getServerPuzzlesSnapshot);
  const notation = useSettings((s) => s.notation);
  const [idx, setIdx] = useState(0);
  const [status, setStatus] = useState<'solve' | 'wrong' | 'solved' | 'revealed'>('solve');
  const [hint, setHint] = useState(false);

  const unsolved = puzzles.filter((p) => !p.solved);
  const pool = unsolved.length > 0 ? unsolved : puzzles;
  const puzzle: UserPuzzle | null = pool.length > 0 ? (pool[idx % pool.length] ?? pool[0]!) : null;

  useEffect(() => {
    const board = useBoardStore.getState();
    if (!puzzle) {
      board.setOnSquare(null);
      board.loadMoves([]);
      return;
    }
    const gen = board.generation + 1;
    useBoardStore.setState({
      generation: gen,
      ply: 0,
      pieces: piecesFromFen(puzzle.fen, gen),
      captured: null,
      lastMove: null,
      lastSan: null,
      checked: null,
      mated: false,
      live: false,
      input: EMPTY_INPUT,
      marks: [],
      premove: null,
      promotion: null,
    });
    const rules = createGame(puzzle.fen);
    board.setOnSquare((sq) => {
      const scene = useBoardStore.getState();
      const res = clickSquare(rules, puzzle.color, scene.input, sq);
      scene.setInput(res.input);
      if (res.kind === 'move' || res.kind === 'promote') {
        const uci = res.kind === 'move' ? res.uci : `${res.from}${res.to}q`;
        if (uci === puzzle.bestUci || uci.slice(0, 4) === puzzle.bestUci.slice(0, 4)) {
          const moved = applyUci(useBoardStore.getState().pieces, puzzle.bestUci);
          useBoardStore.setState({
            pieces: moved.pieces,
            lastMove: [puzzle.bestUci.slice(0, 2), puzzle.bestUci.slice(2, 4)],
            input: EMPTY_INPUT,
          });
          board.setOnSquare(null);
          markPuzzleSolved(puzzle.id);
          setStatus('solved');
        } else {
          setStatus('wrong');
        }
      }
    });
    return () => {
      board.setOnSquare(null);
      board.setInput(EMPTY_INPUT);
    };
  }, [puzzle]);

  const goNext = () => {
    setIdx((n) => n + 1);
    setStatus('solve');
    setHint(false);
  };

  const reveal = () => {
    if (!puzzle) return;
    const moved = applyUci(useBoardStore.getState().pieces, puzzle.bestUci);
    useBoardStore.setState({
      pieces: moved.pieces,
      lastMove: [puzzle.bestUci.slice(0, 2), puzzle.bestUci.slice(2, 4)],
      input: EMPTY_INPUT,
    });
    useBoardStore.getState().setOnSquare(null);
    setStatus('revealed');
  };

  const showHint = () => {
    if (!puzzle) return;
    setHint(true);
    useBoardStore.getState().setInput({ selected: puzzle.bestUci.slice(0, 2), targets: [] });
  };

  const clsLabel = puzzle?.classification === 'blunder' ? 'Зевок' : puzzle?.classification === 'miss' ? 'Промах' : 'Ошибка';

  return (
    <AppShell
      board={<GameBoard orientation={puzzle?.color ?? 'w'} />}
      panelLabel="Мои задачи"
      panel={
        <>
          <PanelBody>
            <Link className="back" href="/">
              <BackIcon />
              Новая партия
            </Link>
            <div>
              <h1 className="h2">Мои задачи</h1>
              <p className="lede">Исправьте собственные ошибки и зевки из прошлых партий.</p>
            </div>
            {!puzzle ? (
              <div className="notice" role="status">
                <div>
                  <b>Задач пока нет</b>
                  <p>Сыграйте партию и откройте разбор — ваши зевки и ошибки автоматически попадут сюда.</p>
                </div>
              </div>
            ) : (
              <div className="puzzle-card" data-testid="puzzle-card">
                <div className="puzzle-meta">
                  <span>Ход {puzzle.color === 'w' ? 'белых' : 'чёрных'}</span>
                  <span>
                    Нерешённых: <b>{unsolved.length}</b> / {puzzles.length}
                  </span>
                </div>
                <p className="puzzle-prev">
                  В партии вы сыграли <b>{formatSan(puzzle.playedSan, notation)}</b> ({clsLabel}). Найдите лучший ход.
                </p>
                {status === 'wrong' && (
                  <p className="puzzle-feedback err" role="status">
                    Не совсем — попробуйте другой ход или возьмите подсказку.
                  </p>
                )}
                {status === 'solved' && (
                  <p className="puzzle-feedback ok" role="status">
                    Верно! Лучший ход — <b>{formatSan(puzzle.bestSan, notation)}</b>.
                  </p>
                )}
                {status === 'revealed' && (
                  <p className="puzzle-feedback" role="status">
                    Ответ: <b>{formatSan(puzzle.bestSan, notation)}</b>.
                  </p>
                )}
                {hint && status !== 'solved' && status !== 'revealed' && (
                  <p className="puzzle-feedback">
                    Подсказка: посмотрите на фигуру на <b>{puzzle.bestUci.slice(0, 2)}</b>.
                  </p>
                )}
              </div>
            )}
          </PanelBody>
          <PanelFoot>
            {puzzle && (status === 'solved' || status === 'revealed') ? (
              <button type="button" className="btn primary block" onClick={goNext}>
                Следующая задача
              </button>
            ) : puzzle ? (
              <div className="row">
                <button type="button" className="btn block" onClick={showHint}>
                  Подсказка
                </button>
                <button type="button" className="btn block" onClick={reveal}>
                  Показать ответ
                </button>
              </div>
            ) : (
              <Link className="btn primary block" href="/">
                Сыграть партию
              </Link>
            )}
          </PanelFoot>
        </>
      }
    />
  );
}
