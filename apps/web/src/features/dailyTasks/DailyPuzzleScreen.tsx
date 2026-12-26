'use client';

import { createGame, START_FEN } from '@chess/chess-core';
import type { UCI } from '@chess/contract';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { GameBoard } from '@/components/board/GameBoard';
import { useBoardStore, type BoardMove } from '@/components/board/game/boardStore';
import { AppShell, PanelBody, PanelFoot } from '@/components/layout/AppShell';
import { usePhone } from '@/components/layout/usePhone';
import { hasSecretMonster, useAlbumStore } from '@/features/album/albumStore';
import { NewMonsterNote } from '@/features/album/NewMonsterNote';
import { useToday } from '@/features/daily/useToday';
import { refusalText } from '@/features/game/moveHint';
import { clickSquare, EMPTY_INPUT } from '@/features/online/moveInput';
import { playChessSound, playCoinSound } from '@/features/sound/sounds';
import { isServerProgressActive, runAccountAction } from '@/features/progress/progressSync';
import { useDailyTasksStore } from './dailyTasksStore';
import { getDailyPuzzle, goalText, isMatePuzzle, TASK_DIFFICULTIES, type DailyPuzzle, type TaskDifficulty } from './puzzlesDb';

/** Экран /tasks. Новый день или выбор сложности пересоздаёт задачу с чистым состоянием. */
export function DailyPuzzleScreen() {
  const today = useToday();
  const date = useDailyTasksStore((s) => s.date);
  const chosen = useDailyTasksStore((s) => s.chosenDifficulty);
  // Вчерашний выбор не считается: сложность на сегодня ещё не выбрана.
  if (!today || date !== today || !chosen) return <ChooseScreen ready={today !== ''} />;
  return <PuzzleGame key={`${today}:${chosen}`} today={today} difficulty={chosen} />;
}

/** Сложность на сегодня не выбрана (прямая ссылка или наступил новый день). */
function ChooseScreen({ ready }: { ready: boolean }) {
  useEffect(() => {
    const board = useBoardStore.getState();
    board.loadFen(START_FEN, []);
    board.setMarks([]);
    board.setOnSquare(null);
  }, []);
  return (
    <AppShell
      boardRole="decor"
      panelLabel="Задача дня"
      board={<GameBoard orientation="w" />}
      panel={
        <>
          <PanelBody>
            <h1 className="h2">Задача дня</h1>
            {ready && <p className="hint-text">Выберите сложность. В сутки доступна одна задача.</p>}
          </PanelBody>
          <PanelFoot>
            <button
              type="button"
              className="btn primary block"
              disabled={!ready}
              onClick={() => useDailyTasksStore.getState().setModalOpen(true)}
            >
              Выбрать задачу
            </button>
            <Link className="btn ghost block" href="/">
              На главную
            </Link>
          </PanelFoot>
        </>
      }
    />
  );
}

/** Ходы решения для доски: решённая задача после перезагрузки показывает финал, а не начальную позицию. */
function solutionMoves(puzzle: DailyPuzzle): BoardMove[] {
  const g = createGame(puzzle.fen);
  return puzzle.solution.map((uci) => [uci, g.move(uci)!.san]);
}

function PuzzleGame({ today, difficulty }: { today: string; difficulty: TaskDifficulty }) {
  const solved = useDailyTasksStore((s) => s.solved);
  const hintUsed = useDailyTasksStore((s) => s.hintUsed);
  const lastMonster = useDailyTasksStore((s) => s.lastMonster);
  const monsterLeft = useAlbumStore((s) => hasSecretMonster(s.owned));
  const consumeHint = useDailyTasksStore((s) => s.consumeHint);
  const markSolved = useDailyTasksStore((s) => s.markSolved);
  const setModalOpen = useDailyTasksStore((s) => s.setModalOpen);
  const phone = usePhone();

  const meta = TASK_DIFFICULTIES.find((d) => d.id === difficulty) ?? TASK_DIFFICULTIES[0]!;
  const puzzle = useMemo(() => getDailyPuzzle(today, difficulty), [today, difficulty]);

  const [step, setStep] = useState(() => (solved ? puzzle.solution.length : 0)); // индекс хода в puzzle.solution (чётный — ход игрока)
  const [played, setPlayed] = useState<BoardMove[]>(() => (solved ? solutionMoves(puzzle) : []));
  const [feedback, setFeedback] = useState<{ kind: 'info' | 'error' | 'ok' | 'rule'; text: string } | null>(null);
  const [hintSquare, setHintSquare] = useState<string | null>(null);
  const replyTimerRef = useRef<number | null>(null);

  const isSolvedNow = solved || step >= puzzle.solution.length;

  const currentFen = useMemo(() => {
    const g = createGame(puzzle.fen);
    for (const [uci] of played) g.move(uci);
    return g.fen();
  }, [puzzle.fen, played]);

  useEffect(() => {
    const board = useBoardStore.getState();
    board.loadFen(puzzle.fen, played);
    board.setMarks([]);
  }, [puzzle.fen, played]);

  useEffect(() => {
    return () => {
      if (replyTimerRef.current) window.clearTimeout(replyTimerRef.current);
      useBoardStore.getState().setOnSquare(null);
      useBoardStore.getState().setInput(EMPTY_INPUT);
    };
  }, []);

  useEffect(() => {
    const board = useBoardStore.getState();
    if (isSolvedNow || step % 2 === 1) {
      board.setOnSquare(null);
      return;
    }

    const handleMove = (uci: UCI) => {
      const expected = puzzle.solution[step];
      const g = createGame(currentFen);
      const mv = g.move(uci);
      if (!mv) return;

      const isMateNow = g.status().reason === 'checkmate';
      const isFinalStep = step === puzzle.solution.length - 1;

      // Любой мат решает задачу, даже если в решении записан другой ход.
      if (uci === expected || isMateNow) {
        const nextPlayed: BoardMove[] = [...played, [uci, mv.san]];
        setPlayed(nextPlayed);
        setHintSquare(null);
        board.setInput(EMPTY_INPUT);

        if (isMateNow || isFinalStep) {
          setStep(puzzle.solution.length);
          playChessSound(isMateNow ? 'mate' : 'capture');
          if (isServerProgressActive()) {
            void runAccountAction({ type: 'solve_puzzle' }).then((res) => {
              if (res && res.brains > 0) playCoinSound();
              if (res?.monster) useDailyTasksStore.setState({ lastMonster: res.monster });
            });
          } else if (markSolved() > 0) {
            playCoinSound();
          }
          setFeedback({ kind: 'ok', text: isMateNow ? 'Мат!' : 'Решающий перевес!' });
        } else {
          setStep(step + 1);
          playChessSound(mv.san.includes('x') ? 'capture' : 'check');
          setFeedback({ kind: 'info', text: 'Отличный ход! Соперник отвечает…' });
          const oppMove = puzzle.solution[step + 1];
          if (oppMove) {
            replyTimerRef.current = window.setTimeout(() => {
              const gReply = createGame(g.fen());
              const oppRes = gReply.move(oppMove);
              if (oppRes) {
                setPlayed((prev) => [...prev, [oppMove, oppRes.san]]);
                playChessSound(oppRes.san.includes('x') ? 'capture' : 'move');
              }
              setStep((s) => s + 1);
              setFeedback({ kind: 'info', text: 'Найдите следующий ход!' });
            }, 420);
          }
        }
      } else {
        setFeedback({ kind: 'error', text: 'Не тот ход — попробуй найти сильнее!' });
        board.setInput(EMPTY_INPUT);
      }
    };

    const g = createGame(currentFen);
    board.setOnSquare((sq, drop) => {
      const res = clickSquare(g, puzzle.side, useBoardStore.getState().input, sq, drop);
      board.setInput(res.input);
      // Недопустимый ход (CHE-282) — не ошибка в задаче: текст там же, вид другой. Держится до следующего действия.
      if (res.kind === 'reject') setFeedback({ kind: 'rule', text: refusalText(res.refusal) });
      else setFeedback((f) => (f?.kind === 'rule' ? null : f));
      if (res.kind === 'move') {
        handleMove(res.uci);
      } else if (res.kind === 'promote') {
        void board.askPromotion({ from: res.from, to: res.to, color: puzzle.side }).then((p) => {
          if (p) handleMove(`${res.from}${res.to}${p}`);
        });
      }
    });
  }, [currentFen, isSolvedNow, markSolved, played, puzzle.side, puzzle.solution, step]);

  const onHint = () => {
    if (isSolvedNow || hintUsed || step % 2 === 1) return;
    const nextUci = puzzle.solution[step];
    if (!nextUci) return;
    if (!consumeHint()) return;
    if (isServerProgressActive()) void runAccountAction({ type: 'use_puzzle_hint' });
    const fromSq = nextUci.slice(0, 2);
    setHintSquare(fromSq);
    const g = createGame(currentFen);
    const targets = g.legalMoves(fromSq).map((m) => m.to);
    useBoardStore.getState().setInput({ selected: fromSq, targets });
    setFeedback({ kind: 'info', text: `Подсказка: походите фигурой с клетки ${fromSq.toUpperCase()}.` });
  };

  const onRestart = () => {
    if (replyTimerRef.current) window.clearTimeout(replyTimerRef.current);
    setStep(0);
    setPlayed([]);
    setHintSquare(null);
    setFeedback(null);
  };

  // Монстра обещаем, только пока есть кого дать. После решения его показывает своя карточка.
  const withMonster = difficulty === 'hard' && !isSolvedNow && monsterLeft;
  const mate = useMemo(() => isMatePuzzle(puzzle), [puzzle]);

  const subtitle = isSolvedNow ? 'Задача дня выполнена!' : mate ? 'Соперник не сможет защититься' : 'Другие ходы перевеса не дают';

  const hintButton = (
    <button
      type="button"
      className={phone ? 'btn' : 'btn block'}
      disabled={isSolvedNow || hintUsed || step % 2 === 1}
      onClick={onHint}
      data-testid="puzzle-hint-btn"
    >
      {hintUsed ? (hintSquare ? `Подсказка: клетка ${hintSquare.toUpperCase()}` : 'Подсказка использована') : 'Подсказка (1)'}
    </button>
  );
  const restartButton = !isSolvedNow && played.length > 0 && (
    <button type="button" className="btn block" onClick={onRestart}>
      Начать задачу заново
    </button>
  );
  const reward = (
    <span>
      {isSolvedNow ? 'Начислено' : 'Награда'}: <b>
        +{meta.reward} мозгов{withMonster && ' и монстр в альбом'}
      </b>
    </span>
  );
  const monsterNote = isSolvedNow && lastMonster && <NewMonsterNote no={lastMonster} />;
  const solutionNote = isSolvedNow && puzzle.note && <p className="hint-text">{puzzle.note}</p>;
  const feedbackProps = feedback && {
    className: `puzzle-feedback ${feedback.kind}`,
    role: feedback.kind === 'error' ? 'alert' : 'status',
    'data-testid': 'puzzle-feedback',
  };

  // Телефон стоя (CHE-257): цель и ответ сразу под доской, кнопки у нижнего края, возврат в шапке.
  const phonePanel = (
    <>
      <div className="ph-puzzle">
        <div className="puzzle-goal">
          <b>{isSolvedNow ? subtitle : goalText(puzzle)}</b>
        </div>
        {/* Место постоянное: ошибка, подсказка и результат сменяют друг друга, доска не прыгает. */}
        {isSolvedNow ? (
          <div className="puzzle-feedback ok" role="status" data-testid="puzzle-feedback">
            {feedback?.kind === 'ok' && <span>{feedback.text}</span>}
            {reward}
          </div>
        ) : feedbackProps ? (
          <div {...feedbackProps}>{feedback.text}</div>
        ) : (
          <p className="puzzle-feedback idle">{subtitle}</p>
        )}
      </div>
      <div className="ph-puzzle-more">
        {monsterNote}
        {solutionNote}
        <div className="puzzle-head">
          <img src={meta.avatar} alt="" width={44} height={44} className="avatar" draggable={false} />
          <div>
            <h2>{puzzle.title}</h2>
            <p>
              <span className={`task-pill task-pill-${meta.id}`}>{meta.label}</span>
              {!isSolvedNow && reward}
            </p>
          </div>
        </div>
        {restartButton}
      </div>
      <div className="ph-foot ph-review-bar ph-puzzle-bar" role="group" aria-label="Действия с задачей">
        {!isSolvedNow && hintButton}
        <button type="button" className={isSolvedNow ? 'btn primary' : 'btn'} onClick={() => setModalOpen(true)}>
          Другие задачи
        </button>
      </div>
    </>
  );

  const panel = (
    <>
      <PanelBody>
        <div className="puzzle-head">
          <img src={meta.avatar} alt="" width={54} height={54} className="avatar" draggable={false} />
          <div>
            <span className={`task-pill task-pill-${meta.id}`}>{meta.label}</span>
            <h1 className="h2" style={{ marginTop: 6 }}>
              {puzzle.title}
            </h1>
          </div>
        </div>

        <div className="puzzle-goal">
          <b>{goalText(puzzle)}</b>
          <span>{subtitle}</span>
        </div>

        {solutionNote}

        <div className="puzzle-reward-bar">
          <img src="/assets/theme/monsters/brain-icon.png" alt="" width={24} height={24} draggable={false} />
          {reward}
        </div>

        {feedbackProps && <div {...feedbackProps}>{feedback.text}</div>}

        {monsterNote}

        <div className="puzzle-actions">
          {hintButton}
          {restartButton}
          <button type="button" className="btn block" onClick={() => setModalOpen(true)}>
            Другие задачи
          </button>
        </div>
      </PanelBody>
      <PanelFoot>
        <Link className="btn primary block" href="/">
          На главную
        </Link>
      </PanelFoot>
    </>
  );

  return (
    <AppShell
      panelLabel="Задача дня"
      phone={{ view: 'puzzle', title: 'Задача дня' }}
      board={<GameBoard orientation={puzzle.side} />}
      panel={phone ? phonePanel : panel}
    />
  );
}
