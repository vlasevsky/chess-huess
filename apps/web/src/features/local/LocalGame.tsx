'use client';

import type { Color, EndReason, GameResult } from '@chess/contract';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { GameBoard } from '@/components/board/GameBoard';
import { useReviewFen, useReviewGame, useReviewOpen, useReviewScene, useReviewScreen } from '@/features/review/hooks';
import { useTabTitle } from '@/features/about/useTabTitle';
import { ReviewBoardLayer, ReviewButton, ReviewNote, ReviewPanel, useCanReview } from '@/features/review/Review';
import type { ReviewPlayer } from '@/features/review/parts';
import { useBoardStore } from '@/components/board/game/boardStore';
import { AppShell, PanelBody, PanelFoot } from '@/components/layout/AppShell';
import { useMaterial } from '@/components/game/Material';
import { AgreeDrawButton, AgreeDrawDialog, ConfirmDialog, ResignButton } from '@/components/game/GameActions';
import { PhoneBarButton, PhoneCheckButton, PhoneMatch, PhoneMore } from '@/components/game/PhoneMatch';
import { usePhone } from '@/components/layout/usePhone';
import { Clock, FlipBoardButton, MatchStatus, MoveList, movesMeta, PlayerPlate, ResultCard, ShowResultButton, useCheckedSide } from '@/components/game/Match';
import { useResultShown, useResultView } from '@/components/game/resultView';
import { BackIcon, DrawIcon, UndoIcon } from '@/components/ui/icons';
import { TimePicker } from '@/features/home/pickers';
import { choosePromotion } from '@/features/game/promotion';
import { clickSquare, EMPTY_INPUT } from '@/features/online/moveInput';
import { presetById, remaining } from './clock';
import { DEFAULT_LOCAL_PLAYERS, LOCAL_AVATARS, rulesOf, turnOf, useLocalStore } from './localStore';
import { localResignDetail, localResultText, sideName } from './texts';
import { monsterByNo } from '@/features/album/albumStore';
import { Avatar } from '@/components/profile/Avatar';
import { colorOfPly, MoveCheckSlot, useMoveCheckAction, useMoveCheckGame } from '@/features/moveCheck/MoveCheck';
import { HistoryBanner, useHistoryControls, useHistoryView } from '@/features/game/historyView';

/** Как часто перерисовываем часы и проверяем флаг. */
const TICK_MS = 100;
/** Как часто сохраняем остатки часов в localStorage. */
const SAVE_MS = 1000;

/** «Вдвоём на одном экране» (Pass & Play): настройка таймера, партия, итог. Маршрут /local. */
export function LocalGame() {
  const phase = useLocalStore((s) => s.phase);
  const loaded = useLocalStore((s) => s.loaded);

  useEffect(() => {
    useLocalStore.getState().restore();
    // Закрытие или перезагрузка вкладки: сохраняем остатки часов на этот момент.
    const save = () => useLocalStore.getState().save();
    window.addEventListener('pagehide', save);
    return () => {
      window.removeEventListener('pagehide', save);
      save();
    };
  }, []);

  useLocalReview();
  const reviewOpen = useReviewOpen();
  useTabTitle(reviewOpen ? 'Game Review' : null);

  useSceneSync();
  useLocalMoveCheck();
  const movesLen = useLocalStore((s) => s.moves.length);
  const viewPly = useHistoryView((s) => s.viewPly);
  useHistoryControls(movesLen, phase === 'playing' && !reviewOpen);
  const resultShown = useResultShown(phase === 'over');
  const setup = phase === 'setup';
  const hud = useLocalHud(!setup);
  // На разборе карточки итога нет: панель разбора вместо неё (CHE-45).
  const overShown = resultShown && !reviewOpen;
  const reviewScreen = useReviewScreen();

  return (
    <AppShell
      // Pass & Play: белые внизу, доска сама не поворачивается (кнопка ⇅ — вручную).
      board={
        <>
          <GameBoard orientation="w" />
          <ReviewBoardLayer />
        </>
      }
      top={hud?.top}
      bottom={hud?.bottom}
      banner={!setup && !reviewOpen && viewPly !== null ? <HistoryBanner /> : undefined}
      dim={overShown || (!setup && !reviewOpen && viewPly !== null)}
      playing={phase === 'playing'}
      phone={setup ? undefined : reviewOpen ? reviewScreen : { view: 'match', title: 'На одном экране' }}
      overlay={overShown && <LocalResult />}
      panelLabel={setup ? 'Вдвоём на одном экране' : reviewOpen ? 'Разбор партии' : 'Партия'}
      panel={setup ? loaded && <SetupPanel /> : reviewOpen ? <LocalReviewPanel /> : <LocalPanel />}
    />
  );
}

/** Сцена следует за ходами; белые всегда внизу, доска не поворачивается. */
function useSceneSync() {
  const moves = useLocalStore((s) => s.moves);
  const phase = useLocalStore((s) => s.phase);
  const viewPly = useHistoryView((s) => s.viewPly);

  useEffect(() => {
    const scene = useBoardStore.getState();
    const target = moves.map((m) => [m.uci, m.san] as const);
    if (viewPly !== null) {
      scene.loadMoves(target.slice(0, viewPly));
      return;
    }
    if (target.length === scene.ply + 1) scene.playMove(target.at(-1)!);
    else if (target.length !== scene.ply) scene.loadMoves(target);
  }, [moves, viewPly]);

  useEffect(() => {
    const scene = useBoardStore.getState();
    scene.loadMoves([]);
    return () => {
      scene.setOnSquare(null);
      scene.setInput(EMPTY_INPUT);
      scene.reset();
    };
  }, []);

  useEffect(() => {
    const scene = useBoardStore.getState();
    scene.setOnSquare(phase === 'playing' && viewPly === null ? onSquare : null);
    if (phase !== 'playing') {
      scene.setInput(EMPTY_INPUT);
      // Флаг, сдача или ничья во время выбора превращения — меню закрываем.
      if (scene.promotion) scene.answerPromotion(null);
    }
  }, [phase, viewPly]);
}

/** «Проверка хода» (CHE-44): у каждой стороны своя 1/1, счётчик по id партии. */
function useLocalMoveCheck() {
  const phase = useLocalStore((s) => s.phase);
  const gameId = useLocalStore((s) => s.gameId);
  const moves = useLocalStore((s) => s.moves);
  useMoveCheckGame(phase !== 'setup' && gameId ? gameId : null, moves);
}

/** Ход делает сторона, чья очередь: обе стороны за одной доской. */
function onSquare(square: string) {
  const { phase, moves } = useLocalStore.getState();
  if (phase !== 'playing') return;
  const scene = useBoardStore.getState();
  const rules = rulesOf(moves);
  const turn = rules.turn();
  const r = clickSquare(rules, turn, scene.input, square);
  scene.setInput(r.input);
  if (r.kind === 'move') useLocalStore.getState().move(r.uci);
  if (r.kind === 'promote') void promote(r.from, r.to, turn, moves.length);
}

async function promote(from: string, to: string, color: Color, ply: number) {
  const piece = await choosePromotion({ from, to, color });
  useBoardStore.getState().setInput(EMPTY_INPUT);
  const s = useLocalStore.getState();
  // Пока выбирали фигуру, партия могла кончиться (флаг) — тогда хода нет.
  if (piece && s.phase === 'playing' && s.moves.length === ply) s.move(from + to + piece);
}

function SetupPanel() {
  const preset = useLocalStore((s) => s.preset);
  const players = useLocalStore((s) => s.players);
  const store = useLocalStore.getState();
  const playerRow = (color: Color, label: string) => (
    <div key={color} className="group">
      <label className="label" htmlFor={`local-name-${color}`}>
        {label}
      </label>
      <div className="field">
        <input
          id={`local-name-${color}`}
          value={players[color].name}
          maxLength={24}
          placeholder={DEFAULT_LOCAL_PLAYERS[color].name}
          onChange={(e) => store.setPlayer(color, { name: e.target.value })}
        />
      </div>
      <div className="chips" role="group" aria-label={`Аватар: ${label}`}>
        {LOCAL_AVATARS.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={players[color].avatar === id}
            className={`chip${players[color].avatar === id ? ' on' : ''}`}
            onClick={() => store.setPlayer(color, { avatar: id })}
          >
            <Avatar id={id} size={22} />
            {monsterByNo(id)?.name}
          </button>
        ))}
      </div>
    </div>
  );
  return (
    <div className="panel-form" role="form" aria-label="Вдвоём на одном экране">
      <PanelBody>
        <Link className="back" href="/">
          <BackIcon />
          Новая партия
        </Link>
        <div>
          <h1 className="h2">На одном экране</h1>
          <p className="lede">Ходите по очереди за одной доской. Часы стороны пойдут после её первого хода.</p>
        </div>
        {playerRow('w', 'Белые')}
        {playerRow('b', 'Чёрные')}
        <TimePicker
          value={preset}
          onChange={(p) => store.setPreset(p)}
          hint="Ходите по очереди. Часы переключаются сами после каждого хода."
        />
      </PanelBody>
      <PanelFoot>
        <button type="button" className="btn primary block" onClick={() => store.start()}>
          Начать партию
        </button>
      </PanelFoot>
    </div>
  );
}

/** Текущее время, пока идут часы; заодно проверяет флаг. */
function useTicker(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    let saved = Date.now();
    const id = window.setInterval(() => {
      const t = Date.now();
      const store = useLocalStore.getState();
      store.tick(t);
      // Раз в секунду пишем остатки часов: перезагрузка не вернёт потраченное время.
      if (t - saved >= SAVE_MS) {
        store.save(t);
        saved = t;
      }
      setNow(t);
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [running]);
  return now;
}

/** Плашки «Белые» (рыцарь) и «Чёрные» (маг) с часами. */
function useLocalHud(shown: boolean) {
  const moves = useLocalStore((s) => s.moves);
  const phase = useLocalStore((s) => s.phase);
  const clock = useLocalStore((s) => s.clock);
  const players = useLocalStore((s) => s.players);
  const over = phase === 'over';
  const turn = turnOf(moves);
  const now = useTicker(shown && !over && clock?.runningSince != null);
  const fen = useMemo(() => rulesOf(moves).fen(), [moves]);
  const material = useMaterial(useReviewFen(fen));
  // На разборе часов нет (docs/design/review.md).
  const reviewOpen = useReviewOpen();
  if (!shown) return null;
  const row = (color: Color, pos: 'top' | 'bottom') => {
    const active = !over && turn === color;
    const ms = clock && !reviewOpen ? remaining(clock, color, turn, now) : null;
    const displayName = players[color].name.trim() || DEFAULT_LOCAL_PLAYERS[color].name;
    return (
      <>
        <PlayerPlate
          avatar={players[color].avatar}
          name={displayName}
          tag={sideName(color).toLowerCase()}
          active={active}
          color={color}
          material={material}
          testId={`plate-${color}`}
          turnLabel={color === 'w' ? 'Ход белых' : 'Ход чёрных'}
          pos={pos}
        />
        {ms !== null && (
          <Clock ms={ms} running={active && clock?.runningSince != null} active={active} label={`Часы: ${sideName(color).toLowerCase()}`} />
        )}
      </>
    );
  };
  return { top: row('b', 'top'), bottom: row('w', 'bottom') };
}

function LocalPanel() {
  const moves = useLocalStore((s) => s.moves);
  const phase = useLocalStore((s) => s.phase);
  const preset = useLocalStore((s) => s.preset);
  const result = useLocalStore((s) => s.result);
  const checked = useCheckedSide();
  const over = phase === 'over';
  const turn = turnOf(moves);
  const store = useLocalStore.getState();
  const resultClosed = useResultView((s) => s.closed) && over;
  const check = !over && checked === turn;
  const canTakeback = !over && moves.length > 0;
  const [askTakeback, setAskTakeback] = useState(false);

  useEffect(() => {
    if (!canTakeback) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || e.shiftKey) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const t = e.target;
      if (t instanceof Element && t.closest('input, textarea, select, [contenteditable="true"]')) return;
      e.preventDefault();
      setAskTakeback(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canTakeback]);

  const phone = usePhone();
  const viewPly = useHistoryView((s) => s.viewPly);
  const lastSide = moves.length > 0 ? colorOfPly(moves.length - 1) : null;
  const moveCheck = useMoveCheckAction(lastSide, moves);
  const [askDraw, setAskDraw] = useState(false);
  const takebackDialog = askTakeback && canTakeback && (
    <ConfirmDialog
      title={`${turn === 'w' ? 'Белые' : 'Чёрные'}, разрешаете отменить ход?`}
      detail="Последний ход будет возвращён, часы не откатятся."
      onYes={() => {
        setAskTakeback(false);
        store.takeback();
      }}
      onNo={() => setAskTakeback(false)}
    />
  );

  if (phone) {
    if (over) return null; // полоса и экран итога — PhoneEnd
    return (
      <>
        <PhoneMatch
          status={check ? `Шах ${turn === 'w' ? 'белым' : 'чёрным'}! Защитите короля.` : `Ход ${turn === 'w' ? 'белых' : 'чёрных'}`}
          sans={moves.map((m) => m.san)}
          check={moveCheck}
          checkSide={lastSide === 'w' ? 'белых' : 'чёрных'}
        >
          <PhoneBarButton icon={<UndoIcon />} label="Отменить" disabled={!canTakeback} onClick={() => setAskTakeback(true)} />
          <PhoneCheckButton check={moveCheck} />
          <PhoneBarButton icon={<DrawIcon />} label="Ничья" menu onClick={() => setAskDraw(true)} />
          <PhoneMore onResign={() => store.resign()} resignDetail={localResignDetail(turn)} />
        </PhoneMatch>
        {takebackDialog}
        {askDraw && (
          <AgreeDrawDialog
            turn={turn}
            onYes={() => {
              setAskDraw(false);
              store.agreeDraw();
            }}
            onNo={() => setAskDraw(false)}
          />
        )}
      </>
    );
  }

  return (
    <>
      <PanelBody>
        <MatchStatus
          turn={over ? (result === '0-1' ? 'b' : 'w') : turn}
          title={over ? 'Партия окончена' : `Ход ${turn === 'w' ? 'белых' : 'чёрных'}`}
          detail={check ? `Шах ${turn === 'w' ? 'белым' : 'чёрным'}! Защитите короля.` : `На одном экране · ${presetById(preset)?.label ?? ''}`}
          alert={check}
        />
        <MoveList
          sans={moves.map((m) => m.san)}
          activePly={viewPly}
          onSelectPly={over ? undefined : (p) => useHistoryView.getState().view(p, moves.length)}
        />
        {/* Проверяется последний ход; тратится проверка стороны, которая его сделала. */}
        {!over && (
          <MoveCheckSlot
            side={lastSide}
            moves={moves}
            waitText="Станет доступна после первого хода."
            shared
          />
        )}
      </PanelBody>
      <PanelFoot>
        {over ? (
          <div className={`actions${resultClosed ? '' : ' two'}`}>
            {resultClosed && <ShowResultButton />}
            <Link className="btn ghost" href="/">
              На главную
            </Link>
            <FlipBoardButton />
          </div>
        ) : (
          <div className="actions">
            <button
              type="button"
              className="btn"
              disabled={!canTakeback}
              title="Отменить ход (Ctrl+Z)"
              onClick={() => setAskTakeback(true)}
            >
              <BackIcon />
              Отменить
            </button>
            <AgreeDrawButton turn={turn} onAgree={() => store.agreeDraw()} />
            <ResignButton onResign={() => store.resign()} detail={localResignDetail(turn)} />
            <FlipBoardButton />
          </div>
        )}
      </PanelFoot>
      {takebackDialog}
    </>
  );
}

/** Короткий заголовок для ленты: «Победа белых», «Победа чёрных», «Ничья». */
function shortTitle(result: GameResult, reason: EndReason | null): string {
  if (result === '1-0') return 'Победа белых';
  if (result === '0-1') return 'Победа чёрных';
  return reason ? 'Ничья' : 'Партия окончена';
}

function LocalResult() {
  const result = useLocalStore((s) => s.result);
  const endReason = useLocalStore((s) => s.endReason);
  const flaggedSide = useLocalStore((s) => s.flaggedSide);
  const plies = useLocalStore((s) => s.moves.length);
  const preset = useLocalStore((s) => s.preset);
  const takebacks = useLocalStore((s) => s.takebacks);
  const canReview = useCanReview();
  const meta = [movesMeta(plies, presetById(preset)?.label), takebacks > 0 ? `Отмен: ${takebacks}` : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <ResultCard
      title={shortTitle(result, endReason)}
      ribbon
      detail={resultReason(localResultText(result, endReason, flaggedSide))}
      meta={meta}
      summary={{ players: useLocalPlayers(), me: null, result, plies }}
    >
      <ReviewButton />
      <LocalAgainButtons primary={!canReview} />
      <ReviewNote />
    </ResultCard>
  );
}

/**
 * «Реванш» и «Новая партия» (CHE-85): обе сразу начинают новую партию с текущим контролем,
 * «Изменить» возвращает к выбору таймера.
 */
function LocalAgainButtons({ primary = false }: { primary?: boolean }) {
  const store = useLocalStore.getState();
  return (
    <>
      <div className="row">
        <button type="button" className={primary ? 'btn primary block' : 'btn block'} onClick={() => store.rematch()}>
          Реванш
        </button>
        <button type="button" className="btn block" onClick={() => store.start()}>
          Новая партия
        </button>
      </div>
      <button type="button" className="btn ghost block" onClick={() => store.toSetup()}>
        Изменить
      </button>
    </>
  );
}

function useLocalPlayers(): Record<Color, ReviewPlayer> {
  const players = useLocalStore((s) => s.players);
  const player = (c: Color) => ({ name: players[c].name.trim() || DEFAULT_LOCAL_PLAYERS[c].name, avatar: players[c].avatar });
  return { w: player('w'), b: player('b') };
}

/** Панель разбора на одном экране: выбранные имена и аватарки (CHE-130). */
function LocalReviewPanel() {
  const plies = useLocalStore((s) => s.moves.length);
  const preset = useLocalStore((s) => s.preset);
  return <ReviewPanel players={useLocalPlayers()} me={null} meta={movesMeta(plies, presetById(preset)?.label)} actions={<LocalAgainButtons />} />;
}

/** Заголовок ленты уже называет победителя: в подписи остаётся причина («Победа белых — мат» → «Мат»). */
function resultReason(text: string): string {
  const rest = text.replace(/^(Победа (белых|чёрных)|Ничья) — /, '');
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}

/** Game Review (CHE-45): разбор считается в фоне сразу после конца партии. */
function useLocalReview() {
  const phase = useLocalStore((s) => s.phase);
  const moves = useLocalStore((s) => s.moves);
  const result = useLocalStore((s) => s.result);
  const endReason = useLocalStore((s) => s.endReason);
  useReviewGame(phase === 'over', moves.map((m) => m.uci), result, endReason);
  useReviewScene();
}
