'use client';

import { AI_LEVEL_NAMES, type Color, type Eval } from '@chess/contract';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { GameBoard } from '@/components/board/GameBoard';
import { useTabTitle } from '@/features/about/useTabTitle';
import { useSession } from '@/features/account/useSession';
import { NewMonsterNote } from '@/features/album/NewMonsterNote';
import { useReviewFen, useReviewGame, useReviewOpen, useReviewScene, useReviewScreen } from '@/features/review/hooks';
import { ReviewBoardLayer, ReviewButton, ReviewNote, ReviewPanel, useCanReview } from '@/features/review/Review';
import type { ReviewPlayer } from '@/features/review/parts';
import { useReviewStore } from '@/features/review/reviewStore';
import { useBoardStore } from '@/components/board/game/boardStore';
import { AppShell, PanelBody, PanelFoot } from '@/components/layout/AppShell';
import { useProfile } from '@/features/profile/profileStore';
import { useMaterial } from '@/components/game/Material';
import { ResignButton } from '@/components/game/GameActions';
import { PhoneBarButton, PhoneCheckButton, PhoneMatch, PhoneMore, SheetClocks } from '@/components/game/PhoneMatch';
import { usePhone } from '@/components/layout/usePhone';
import {
  Clock,
  FlipBoardButton,
  MatchStatus,
  MoveList,
  movesMeta,
  PlayerPlate,
  ResultCard,
  ShowResultButton,
  useCheckedSide,
} from '@/components/game/Match';
import { useResultShown, useResultView } from '@/components/game/resultView';
import { BackIcon, DrawIcon, UndoIcon } from '@/components/ui/icons';
import { useHome } from '@/features/home/homeStore';
import { trackHomeEvent } from '@/features/home/experiments';
import { useFirstVisit } from '@/features/home/firstVisit';
import { rehydrate } from '@/features/shop/syncTabs';
import { ColorPicker, LevelPicker, TimePicker } from '@/features/home/pickers';
import { presetById, type PresetId, remaining } from '@/features/game/clock';
import { choosePromotion } from '@/features/game/promotion';
import { applyClick } from '@/features/game/moveHint';
import { clearPremove, premoveClick, premovesEnabled, takePremove } from '@/features/game/premoveBoard';
import { useSettings } from '@/features/settings/settingsStore';
import { clickSquare, EMPTY_INPUT } from '@/features/online/moveInput';
import { isAiTurn, rulesOf, turnOf, useAiStore } from './aiStore';
import { aiEngine, disposeAiEngine } from './engine';
import { AI_LEVEL_CASES, aiResultText } from './texts';
import { MoveCheckSlot, useMoveCheckAction, useMoveCheckGame } from '@/features/moveCheck/MoveCheck';
import { HistoryBanner, useHistoryControls, useHistoryView } from '@/features/game/historyView';
import { recordHistoryGame } from '@/features/history/historyStore';
import { START_FEN } from '@chess/chess-core';

/**
 * Диапазон естественной паузы «ИИ думает…» (CHE-131): младшие уровни отвечают за ~50 мс,
 * и ход ИИ слипается с ходом игрока. Задержка зависит от числа легальных ходов и джиттера,
 * а при вынужденном ходе или prefers-reduced-motion сводится к MIN_THINK_MS.
 */
export const MIN_THINK_MS = 400;
export const MAX_THINK_MS = 1200;
/** Минимум 20 полных ходов (40 полуходов) и |оценка| ≤ 0.5 пешки для согласия ИИ на ничью (CHE-112). */
export const AI_DRAW_MIN_PLIES = 40;
export const AI_DRAW_MAX_CP = 50;

export function shouldAiAcceptDraw(plies: number, ev: Eval | null | undefined): boolean {
  if (plies < AI_DRAW_MIN_PLIES || !ev || ev.type !== 'cp') return false;
  return Math.abs(ev.value) <= AI_DRAW_MAX_CP;
}

export function aiThinkDelayMs(
  legalMovesCount: number,
  opts?: { reducedMotion?: boolean; random?: () => number },
): number {
  if (opts?.reducedMotion || legalMovesCount <= 1) return MIN_THINK_MS;
  const rand = opts?.random ?? Math.random;
  const complexity = Math.min(Math.max(legalMovesCount - 1, 0), 34) / 34;
  const base = MIN_THINK_MS + complexity * 450;
  const jitter = Math.min(Math.max(rand(), 0), 1) * 350;
  return Math.round(Math.min(MAX_THINK_MS, Math.max(MIN_THINK_MS, base + jitter)));
}

function prefersReducedMotion(): boolean {
  if (useSettings.getState().reduceMotion) return true;
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

/** «Против ИИ»: выбор уровня и цвета, партия с движком в браузере, итог. Маршрут /ai. Без сервера. */
export function AiGame() {
  const phase = useAiStore((s) => s.phase);
  const me = useAiStore((s) => s.me);
  const colorChoice = useHome((s) => s.aiColor);
  const loaded = useAiStore((s) => s.loaded);

  useEffect(() => {
    rehydrate(useHome);
    rehydrate(useFirstVisit);
    useAiStore.getState().restore();
    // Время текущего хода не теряется при уходе со страницы. На телефоне вкладку закрывают уже скрытой.
    const leave = () => useAiStore.getState().saveOnLeave();
    const hide = () => document.visibilityState === 'hidden' && leave();
    window.addEventListener('pagehide', leave);
    document.addEventListener('visibilitychange', hide);
    return () => {
      leave();
      window.removeEventListener('pagehide', leave);
      document.removeEventListener('visibilitychange', hide);
      disposeAiEngine();
    };
  }, []);

  useAiReview();
  const reviewOpen = useReviewOpen();

  useSceneSync();
  useAiTurn();
  useAiMoveCheck();
  const movesLen = useAiStore((s) => s.moves.length);
  const viewPly = useHistoryView((s) => s.viewPly);
  useHistoryControls(movesLen, phase === 'playing' && !reviewOpen);
  const resultShown = useResultShown(phase === 'over');

  const setup = phase === 'setup';
  const level = useAiStore((s) => s.level);
  const myTurn = useAiStore((s) => s.phase === 'playing' && turnOf(s.moves) === s.me);
  useTabTitle(reviewOpen ? 'Разбор партии' : setup ? null : `Против ${AI_LEVEL_CASES[level].against}`, myTurn);
  // На разборе карточки итога нет: панель разбора вместо неё (CHE-45).
  const overShown = resultShown && !reviewOpen;
  // Игрок всегда внизу; на настройке доска уже повёрнута к выбранному цвету.
  const orientation: Color = setup ? (colorChoice === 'b' ? 'b' : 'w') : me;
  const reviewScreen = useReviewScreen();

  return (
    <AppShell
      board={
        <>
          <GameBoard orientation={orientation} />
          <ReviewBoardLayer />
        </>
      }
      top={!setup && <AiPlate />}
      bottom={!setup && <MyPlate />}
      banner={!setup && !reviewOpen && viewPly !== null ? <HistoryBanner /> : undefined}
      dim={overShown || (!setup && !reviewOpen && viewPly !== null)}
      playing={phase === 'playing'}
      boardRole={setup ? 'preview' : 'play'}
      phone={setup ? undefined : reviewOpen ? reviewScreen : { view: 'match', title: `Против ИИ · ${AI_LEVEL_NAMES[level]}` }}
      overlay={overShown && <AiResult />}
      panelLabel={setup ? 'Против ИИ' : reviewOpen ? 'Разбор партии' : 'Партия'}
      panel={setup ? loaded && <SetupPanel /> : reviewOpen ? <AiReviewPanel /> : <AiPanel />}
    />
  );
}

/** Сцена следует за ходами; игрок всегда внизу (за чёрных доска развёрнута). */
function useSceneSync() {
  const moves = useAiStore((s) => s.moves);
  const phase = useAiStore((s) => s.phase);
  const viewPly = useHistoryView((s) => s.viewPly);

  const premoves = useSettings((s) => s.premoves);

  useEffect(() => {
    const scene = useBoardStore.getState();
    const target = moves.map((m) => [m.uci, m.san] as const);
    if (viewPly !== null) {
      scene.loadMoves(target.slice(0, viewPly), { keepPremove: true });
      return;
    }
    if (target.length === scene.ply + 1) scene.playMove(target.at(-1)!);
    else if (target.length !== scene.ply) scene.loadMoves(target, { keepPremove: true });
    // ИИ сходил — запланированный предход играется сразу, если ещё легален (CHE-62).
    const s = useAiStore.getState();
    if (s.phase === 'playing' && turnOf(moves) === s.me) {
      const uci = takePremove(rulesOf(moves));
      if (uci) s.move(uci);
    }
  }, [moves, viewPly]);

  useEffect(() => {
    const scene = useBoardStore.getState();
    scene.loadMoves([]);
    return () => {
      scene.setOnSquare(null);
      scene.setInput(EMPTY_INPUT);
      scene.setOrientation('w');
      scene.reset();
    };
  }, []);

  useEffect(() => {
    const scene = useBoardStore.getState();
    // Во время хода ИИ клик ставит предход или объясняет, чья очередь (CHE-282); при просмотре истории ходы закрыты (CHE-109).
    const active = phase === 'playing' && viewPly === null;
    scene.setOnSquare(active ? onSquare : null);
    if (!premoves || phase !== 'playing') clearPremove();
    if (phase !== 'playing') {
      scene.setInput(EMPTY_INPUT);
      if (scene.promotion) scene.answerPromotion(null);
    }
  }, [phase, premoves, viewPly]);
}

/** «Проверка хода» (CHE-44): счётчик по id партии и бейдж над клеткой. */
function useAiMoveCheck() {
  const phase = useAiStore((s) => s.phase);
  const gameId = useAiStore((s) => s.gameId);
  const moves = useAiStore((s) => s.moves);
  const me = useAiStore((s) => s.me);
  useMoveCheckGame(phase !== 'setup' && gameId ? gameId : null, moves, undefined, me);
}

/** Ход ИИ: как только очередь не игрока — спрашиваем движок; смена позиции или уход отменяют запрос. */
function useAiTurn() {
  const phase = useAiStore((s) => s.phase);
  const plies = useAiStore((s) => s.moves.length);
  const me = useAiStore((s) => s.me);
  const level = useAiStore((s) => s.level);
  const attempt = useAiStore((s) => s.attempt);

  useEffect(() => {
    const store = useAiStore.getState();
    // Позиция уже ушла вперёд (предход сыгран в том же такте) — запрос сделает следующий рендер.
    if (!isAiTurn(store) || store.moves.length !== plies) return;
    const ac = new AbortController();
    const rules = rulesOf(store.moves);
    const fen = rules.fen();
    let thinkMs = aiThinkDelayMs(rules.legalMoves().length, { reducedMotion: prefersReducedMotion() });
    if (store.clock) {
      const aiColor: Color = store.me === 'w' ? 'b' : 'w';
      const aiMs = remaining(store.clock, aiColor, aiColor, Date.now());
      thinkMs = Math.min(thinkMs, Math.max(150, Math.floor(aiMs / 30)));
    }
    store.setThinking(true);
    Promise.all([aiEngine().bestMove(fen, level, ac.signal), delay(thinkMs, ac.signal)])
      .then(([uci]) => {
        if (ac.signal.aborted) return;
        const s = useAiStore.getState();
        s.setThinking(false);
        if (s.phase === 'playing' && s.moves.length === plies && !s.move(uci)) s.setEngineError(true);
      })
      .catch((e: unknown) => {
        if (ac.signal.aborted) return;
        console.error('Движок не ответил', e);
        disposeAiEngine();
        useAiStore.getState().setThinking(false);
        useAiStore.getState().setEngineError(true);
      });
    return () => {
      ac.abort();
      useAiStore.getState().setThinking(false);
    };
  }, [phase, plies, me, level, attempt]);
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const id = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => clearTimeout(id), { once: true });
  });
}

/**
 * Ход игрока кликом или перетаскиванием (только своими фигурами и в свою очередь).
 * В очередь ИИ при включённых предходах клик ставит предход.
 */
function onSquare(square: string, drop?: boolean) {
  const { phase, moves, me, thinking } = useAiStore.getState();
  if (phase !== 'playing') return;
  const rules = rulesOf(moves);
  if ((thinking || turnOf(moves) !== me) && premovesEnabled()) {
    premoveClick(rules.fen(), me, square, drop);
    return;
  }
  const r = clickSquare(rules, me, useBoardStore.getState().input, square, drop);
  applyClick(r);
  if (r.kind === 'move') useAiStore.getState().move(r.uci);
  if (r.kind === 'promote') void promote(r.from, r.to, me, moves.length);
}

async function promote(from: string, to: string, color: Color, ply: number) {
  const piece = await choosePromotion({ from, to, color });
  useBoardStore.getState().setInput(EMPTY_INPUT);
  const s = useAiStore.getState();
  // Пока выбирали фигуру, игрок мог сдаться — тогда хода нет.
  if (piece && s.phase === 'playing' && s.moves.length === ply) s.move(from + to + piece);
}

/** Уровень и цвет общие с главной, время — своё: на главной его нет (CHE-281). */
function SetupPanel() {
  const { level, aiColor, aiPreset, set } = useHome();
  const start = () => {
    const ai = useAiStore.getState();
    ai.setLevel(level);
    ai.setColorChoice(aiColor);
    ai.setPreset(aiPreset);
    ai.start();
  };
  return (
    <div className="panel-form" role="form" aria-label="Против ИИ">
      <PanelBody>
        <Link className="back" href="/">
          <BackIcon />
          Новая партия
        </Link>
        <div>
          <h1 className="h2">Против ИИ</h1>
          <p className="lede">ИИ играет прямо в браузере, без сети. Выберите сложность, цвет и контроль времени.</p>
        </div>
        <LevelPicker level={level} onChange={(l) => set({ level: l })} />
        <ColorPicker value={aiColor} onChange={(c) => set({ aiColor: c })} />
        <TimePicker value={aiPreset} onChange={(p) => set({ aiPreset: p })} />
      </PanelBody>
      <PanelFoot>
        <button type="button" className="btn primary block" onClick={start}>
          Начать партию
        </button>
      </PanelFoot>
    </div>
  );
}

function useAiTicker(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    let saved = Date.now();
    const id = window.setInterval(() => {
      const t = Date.now();
      const s = useAiStore.getState();
      s.tick(t);
      if (t - saved >= 1000) {
        s.save(t);
        saved = t;
      }
      setNow(t);
    }, 100);
    return () => window.clearInterval(id);
  }, [running]);
  return now;
}

function usePosition() {
  const moves = useAiStore((s) => s.moves);
  const fen = useMemo(() => rulesOf(moves).fen(), [moves]);
  return useMaterial(useReviewFen(fen));
}

function AiPlate() {
  const moves = useAiStore((s) => s.moves);
  const phase = useAiStore((s) => s.phase);
  const me = useAiStore((s) => s.me);
  const level = useAiStore((s) => s.level);
  const thinking = useAiStore((s) => s.thinking);
  const clock = useAiStore((s) => s.clock);
  const reviewOpen = useReviewOpen();
  const material = usePosition();
  const ai: Color = me === 'w' ? 'b' : 'w';
  const turn = turnOf(moves);
  const active = phase === 'playing' && turn === ai;
  const now = useAiTicker(phase === 'playing' && clock?.runningSince != null);
  const ms = clock && !reviewOpen ? remaining(clock, ai, turn, now) : null;
  return (
    <>
      <PlayerPlate
        avatar="ai"
        aiLevel={level}
        name={AI_LEVEL_NAMES[level]}
        tag={`ИИ · уровень ${level}`}
        active={active}
        color={ai}
        material={material}
        thinking={thinking}
        testId="plate-ai"
        turnLabel="Ход ИИ"
        pos="top"
      />
      {ms !== null && (
        <Clock ms={ms} running={active && clock?.runningSince != null} active={active} label="Часы: ИИ" />
      )}
    </>
  );
}

function MyPlate() {
  const myName = useProfile((s) => s.displayName);
  const myAvatar = useProfile((s) => s.avatar);
  const moves = useAiStore((s) => s.moves);
  const phase = useAiStore((s) => s.phase);
  const me = useAiStore((s) => s.me);
  const clock = useAiStore((s) => s.clock);
  const reviewOpen = useReviewOpen();
  const material = usePosition();
  const turn = turnOf(moves);
  const active = phase === 'playing' && turn === me;
  const now = useAiTicker(phase === 'playing' && clock?.runningSince != null);
  const ms = clock && !reviewOpen ? remaining(clock, me, turn, now) : null;
  return (
    <>
      <PlayerPlate
        avatar={myAvatar}
        name={myName}
        tag={`Вы · ${me === 'w' ? 'белые' : 'чёрные'}`}
        active={active}
        color={me}
        material={material}
        testId="plate-me"
        mine
        pos="bottom"
      />
      {ms !== null && (
        <Clock ms={ms} running={active && clock?.runningSince != null} active={active} label="Часы: вы" />
      )}
    </>
  );
}

/** Часы в меню «Ещё» на телефоне: меню закрывает плашки, а партия идёт (CHE-283). */
function AiSheetClocks() {
  const moves = useAiStore((s) => s.moves);
  const me = useAiStore((s) => s.me);
  const clock = useAiStore((s) => s.clock);
  const running = clock?.runningSince != null;
  const now = useAiTicker(running);
  if (!clock) return null;
  const turn = turnOf(moves);
  return (
    <SheetClocks
      theirs={remaining(clock, me === 'w' ? 'b' : 'w', turn, now)}
      mine={remaining(clock, me, turn, now)}
      turn={turn === me ? 'mine' : 'theirs'}
      running={running}
      theirsName="ИИ"
      theirsLabel="Часы: ИИ"
    />
  );
}

function AiPanel() {
  const moves = useAiStore((s) => s.moves);
  const phase = useAiStore((s) => s.phase);
  const me = useAiStore((s) => s.me);
  const level = useAiStore((s) => s.level);
  const engineError = useAiStore((s) => s.engineError);
  const thinking = useAiStore((s) => s.thinking);
  const drawDeclinedAtPly = useAiStore((s) => s.drawDeclinedAtPly);
  const timed = useAiStore((s) => s.clock !== null);
  const [drawBusy, setDrawBusy] = useState(false);
  const checked = useCheckedSide();
  const over = phase === 'over';
  const resultClosed = useResultView((s) => s.closed) && over;
  const turn = turnOf(moves);
  const store = useAiStore.getState();
  const check = !over && checked === turn && turn === me;
  const canTakeback = !over && moves.length >= (me === 'w' ? 1 : 2);
  const drawDeclined = drawDeclinedAtPly !== null && moves.length < drawDeclinedAtPly + 2;
  const canOfferDraw = !over && !thinking && !drawBusy && !drawDeclined && moves.length >= 2;

  const offerDraw = async () => {
    if (!canOfferDraw) return;
    const pliesNow = moves.length;
    if (pliesNow < AI_DRAW_MIN_PLIES) {
      store.markDrawDeclined(pliesNow);
      return;
    }
    setDrawBusy(true);
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 2000);
    try {
      const fen = rulesOf(moves).fen();
      const res = await aiEngine().evaluate(fen, { depth: 10, signal: ac.signal });
      if (useAiStore.getState().phase !== 'playing') return;
      if (shouldAiAcceptDraw(pliesNow, res.eval)) useAiStore.getState().agreeDraw();
      else useAiStore.getState().markDrawDeclined(pliesNow);
    } catch {
      if (useAiStore.getState().phase === 'playing') useAiStore.getState().markDrawDeclined(pliesNow);
    } finally {
      clearTimeout(timer);
      setDrawBusy(false);
    }
  };

  useEffect(() => {
    if (!canTakeback) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || e.shiftKey) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const t = e.target;
      if (t instanceof Element && t.closest('input, textarea, select, [contenteditable="true"]')) return;
      e.preventDefault();
      useAiStore.getState().takeback();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canTakeback]);

  const status = over ? 'Партия окончена' : engineError ? 'ИИ не смог сделать ход' : turn === me ? 'Ваш ход' : 'ИИ думает…';
  const phone = usePhone();
  const moveCheck = useMoveCheckAction(me, moves);
  const viewPly = useHistoryView((s) => s.viewPly);
  const matchHintDismissed = useFirstVisit((s) => s.matchHintDismissed);
  const dismissMatchHint = useFirstVisit((s) => s.dismissMatchHint);
  const selectedSq = useBoardStore((s) => s.input.selected);
  const initialMovesRef = useRef(moves.length);
  const trackedFirstMoveRef = useRef(false);

  // Подсказка выбора фигуры в первом матче исчезает после выбора фигуры или хода (CHE-279).
  useEffect(() => {
    if (matchHintDismissed) return;
    if (selectedSq !== null || moves.length > 0) dismissMatchHint();
  }, [matchHintDismissed, selectedSq, moves.length, dismissMatchHint]);

  // Метрика первого хода (CHE-279) и следующего хода после продолжения (CHE-278).
  useEffect(() => {
    if (trackedFirstMoveRef.current || over) return;
    if (moves.length > initialMovesRef.current) {
      trackedFirstMoveRef.current = true;
      if (initialMovesRef.current > 0) trackHomeEvent('resume_next_move', { plies: moves.length });
      else trackHomeEvent('first_move', { mode: 'ai', level });
    }
  }, [moves.length, over, level]);

  const showFirstMatchHint = !over && !engineError && moves.length === 0 && turn === me && !matchHintDismissed;

  if (phone) {
    if (over) return null; // полоса и экран итога — PhoneEnd
    return (
      <PhoneMatch
        status={check ? `${status}. Шах! Защитите короля.` : status}
        sans={moves.map((m) => m.san)}
        check={moveCheck}
        note={
          drawDeclined ? (
            'ИИ отклонил ничью'
          ) : showFirstMatchHint ? (
            <span className="first-match-hint-inline" data-testid="first-match-hint">
              <span>Нажмите на любую свою фигуру, чтобы увидеть ходы.</span>
              <button type="button" className="first-visit-skip" onClick={dismissMatchHint}>
                Пропустить
              </button>
            </span>
          ) : null
        }
        prompt={
          engineError ? (
            <div className="offer" role="alert">
              <p>Движок не ответил</p>
              <div className="row">
                <button type="button" className="btn" onClick={() => store.retryEngine()}>
                  Повторить
                </button>
              </div>
            </div>
          ) : undefined
        }
      >
        <PhoneBarButton icon={<UndoIcon />} label="Отменить" disabled={!canTakeback} onClick={() => store.takeback()} />
        <PhoneCheckButton check={moveCheck} />
        <PhoneBarButton icon={<DrawIcon />} label="Ничья" disabled={!canOfferDraw} busy={drawBusy} onClick={() => void offerDraw()} />
        <PhoneMore onResign={() => store.resign()} clocks={timed && <AiSheetClocks />} />
      </PhoneMatch>
    );
  }

  return (
    <>
      <PanelBody>
        <MatchStatus
          turn={over ? me : turn}
          title={status}
          detail={check ? 'Шах! Защитите короля.' : `Против ИИ · ${AI_LEVEL_NAMES[level]}`}
          alert={check}
        />
        {engineError && !over && (
          <div className="notice" role="alert">
            <div>
              <b>Движок не ответил.</b>
              <div className="row">
                <button type="button" className="btn gold" onClick={() => store.retryEngine()}>
                  Повторить
                </button>
              </div>
            </div>
          </div>
        )}
        {showFirstMatchHint && (
          <div className="first-match-hint" role="status" data-testid="first-match-hint">
            <span>Нажмите на любую свою фигуру, чтобы увидеть доступные ходы.</span>
            <button type="button" className="first-visit-skip" onClick={dismissMatchHint}>
              Пропустить
            </button>
          </div>
        )}
        <MoveList
          sans={moves.map((m) => m.san)}
          activePly={viewPly}
          onSelectPly={over ? undefined : (p) => useHistoryView.getState().view(p, moves.length)}
        />
        {!over && drawDeclined && (
          <p className="review-note" role="status" data-testid="ai-draw-declined">
            ИИ отклонил ничью
          </p>
        )}
        {!over && <MoveCheckSlot side={me} moves={moves} />}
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
              onClick={() => store.takeback()}
            >
              <BackIcon />
              Отменить
            </button>
            <button
              type="button"
              className="btn"
              disabled={!canOfferDraw}
              onClick={() => void offerDraw()}
            >
              Ничья
            </button>
            <ResignButton onResign={() => store.resign()} />
            <FlipBoardButton />
          </div>
        )}
      </PanelFoot>
    </>
  );
}

const controlLabelOf = (preset: PresetId): string => (preset === 'none' ? undefined : presetById(preset)?.label) ?? 'без лимита';

function AiResult() {
  const result = useAiStore((s) => s.result);
  const endReason = useAiStore((s) => s.endReason);
  const me = useAiStore((s) => s.me);
  const plies = useAiStore((s) => s.moves.length);
  const takebacks = useAiStore((s) => s.takebacks);
  const preset = useAiStore((s) => s.preset);
  const newMonster = useAiStore((s) => s.newMonster);
  const brilliantMonster = useAiStore((s) => s.brilliantMonster);
  const canReview = useCanReview();
  const { title, detail } = aiResultText(result, endReason, me);
  const controlLabel = controlLabelOf(preset);
  const meta = [movesMeta(plies, controlLabel), takebacks > 0 ? `Отмен: ${takebacks}` : null].filter(Boolean).join(' · ');
  return (
    <ResultCard
      title={title}
      ribbon={title !== 'Поражение'}
      detail={detail}
      meta={meta}
      summary={{ players: useAiPlayers(), me, result, plies }}
      rematch={
        <button type="button" className="btn" onClick={() => useAiStore.getState().rematch()}>
          Реванш
        </button>
      }
    >
      {newMonster && <NewMonsterNote no={newMonster} />}
      {brilliantMonster && <NewMonsterNote no={brilliantMonster} />}
      <ReviewButton />
      <AiAgainButtons primary={!canReview} />
      <ReviewNote />
    </ResultCard>
  );
}

/**
 * «Реванш» и «Новая партия» (CHE-85): «Реванш» меняет цвет, «Новая партия» сразу стартует с прошлыми
 * настройками, «Изменить» возвращает к выбору уровня и цвета.
 */
function AiAgainButtons({ primary = false }: { primary?: boolean }) {
  const store = useAiStore.getState();
  const phone = usePhone(); // уровень и цвет на телефоне меняют на главной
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
      {!phone && (
        <button type="button" className="btn ghost block" onClick={() => store.toSetup()}>
          Изменить
        </button>
      )}
    </>
  );
}

/** Я и ИИ по цветам: итог на телефоне и разбор. */
function useAiPlayers(): Record<Color, ReviewPlayer> {
  const me = useAiStore((s) => s.me);
  const level = useAiStore((s) => s.level);
  const mine = { name: useProfile((s) => s.displayName), avatar: useProfile((s) => s.avatar) };
  const ai = { name: AI_LEVEL_NAMES[level], avatar: { aiLevel: level } as const };
  return me === 'w' ? { w: mine, b: ai } : { w: ai, b: mine };
}

/** Панель разбора партии против ИИ: белые слева, чёрные справа. */
function AiReviewPanel() {
  const me = useAiStore((s) => s.me);
  const gameId = useAiStore((s) => s.gameId);
  const plies = useAiStore((s) => s.moves.length);
  const preset = useAiStore((s) => s.preset);
  const { status: sessionStatus } = useSession();
  return (
    <ReviewPanel
      players={useAiPlayers()}
      me={me}
      shareGameId={sessionStatus === 'account' ? gameId : null}
      meta={movesMeta(plies, controlLabelOf(preset))}
      actions={<AiAgainButtons />}
    />
  );
}

/** Game Review (CHE-45): разбор считается в фоне сразу после конца партии + запись в историю. */
function useAiReview() {
  const phase = useAiStore((s) => s.phase);
  const gameId = useAiStore((s) => s.gameId);
  const moves = useAiStore((s) => s.moves);
  const result = useAiStore((s) => s.result);
  const endReason = useAiStore((s) => s.endReason);
  const me = useAiStore((s) => s.me);
  const level = useAiStore((s) => s.level);
  const preset = useAiStore((s) => s.preset);
  const moveTimesMs = useAiStore((s) => s.moveTimesMs);
  const takebacks = useAiStore((s) => s.takebacks);
  const myName = useProfile((s) => s.displayName);
  const myAvatar = useProfile((s) => s.avatar);
  useReviewGame(phase === 'over', moves.map((m) => m.uci), result, endReason);
  useReviewScene();

  // Разбор закончился: победа с «Блестящим» ходом игрока открывает Огонька (CHE-204).
  const brilliant = useReviewStore((s) => (s.summary?.[me].classCounts.brilliant ?? 0) > 0);
  useEffect(() => {
    if (phase === 'over' && brilliant) useAiStore.getState().brilliantFound();
  }, [phase, brilliant]);

  useEffect(() => {
    if (phase !== 'over' || !gameId || moves.length < 1 || result === '*') return;
    const mine = { name: myName, avatar: myAvatar };
    const ai = { name: AI_LEVEL_NAMES[level], avatar: { aiLevel: level } as const };
    const controlLabel = controlLabelOf(preset);
    recordHistoryGame({
      id: `ai-${gameId}`,
      mode: 'ai',
      me,
      white: me === 'w' ? mine : ai,
      black: me === 'w' ? ai : mine,
      result,
      endReason,
      ucis: moves.map((m) => m.uci),
      initialFen: START_FEN,
      meta: movesMeta(moves.length, controlLabel),
      timeControl: presetById(preset)?.timeControl ?? null,
      ...(moveTimesMs ? { moveTimesMs } : {}),
      takebacks,
    });
  }, [phase, gameId, moves, result, endReason, me, level, preset, moveTimesMs, takebacks, myName, myAvatar]);
}
