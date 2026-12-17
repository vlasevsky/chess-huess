'use client';

import { AI_LEVEL_NAMES, AI_LEVELS, type Color } from '@chess/contract';
import Link from 'next/link';
import { useEffect, useMemo } from 'react';
import { GameBoard } from '@/components/board/GameBoard';
import { FlipButton } from '@/components/board/FlipButton';
import { useBoardStore } from '@/components/board/game/boardStore';
import { SettingsButton } from '@/components/profile/GuestBadge';
import { Avatar } from '@/components/profile/Avatar';
import { useProfile } from '@/features/profile/profileStore';
import { PlateMaterial, useMaterial } from '@/components/game/Material';
import { ResignButton } from '@/components/game/GameActions';
import { choosePromotion } from '@/features/game/promotion';
import { clearPremove, premoveClick, premovesEnabled, takePremove } from '@/features/game/premoveBoard';
import { useSettings } from '@/features/settings/settingsStore';
import { clickSquare, EMPTY_INPUT } from '@/features/online/moveInput';
import { isAiTurn, rulesOf, turnOf, useAiStore, type ColorChoice } from './aiStore';
import { aiEngine, disposeAiEngine } from './engine';
import { aiResultText } from './texts';

/**
 * Минимальное время «думает»: младшие уровни отвечают за ~50 мс, и ход ИИ
 * слипается с ходом игрока. Пауза даёт увидеть свой ход и индикатор.
 */
export const MIN_THINK_MS = 500;

const COLOR_CHOICES: { id: ColorChoice; label: string }[] = [
  { id: 'w', label: 'Белые' },
  { id: 'b', label: 'Чёрные' },
  { id: 'random', label: 'Случайно' },
];

/** «Против ИИ»: выбор уровня и цвета, партия с движком в браузере, итог. Маршрут /ai. Без сервера. */
export function AiGame() {
  const phase = useAiStore((s) => s.phase);
  const me = useAiStore((s) => s.me);
  const loaded = useAiStore((s) => s.loaded);

  useEffect(() => {
    useAiStore.getState().restore();
    return () => disposeAiEngine();
  }, []);

  useSceneSync();
  useAiTurn();

  return (
    <section className="scene" aria-label="Доска">
      <GameBoard mode="play" orientation={phase === 'setup' ? 'w' : me} />
      <div className="play-overlay">
        {loaded && phase === 'setup' && <SetupCard />}
        {phase !== 'setup' && <AiHud />}
        {phase === 'over' && <ResultCard />}
      </div>
    </section>
  );
}

/** Сцена следует за ходами; игрок всегда внизу (за чёрных доска развёрнута). */
function useSceneSync() {
  const moves = useAiStore((s) => s.moves);
  const phase = useAiStore((s) => s.phase);
  const thinking = useAiStore((s) => s.thinking);

  const premoves = useSettings((s) => s.premoves);

  useEffect(() => {
    const scene = useBoardStore.getState();
    const target = moves.map((m) => [m.uci, m.san] as const);
    if (target.length === scene.ply + 1) scene.playMove(target.at(-1)!);
    else if (target.length !== scene.ply) scene.loadMoves(target);
    // ИИ сходил — запланированный предход играется сразу, если ещё легален (CHE-62).
    const s = useAiStore.getState();
    if (s.phase === 'playing' && turnOf(moves) === s.me) {
      const uci = takePremove(rulesOf(moves));
      if (uci) s.move(uci);
    }
  }, [moves]);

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
    // С предходами доска принимает клики и во время хода ИИ.
    const active = phase === 'playing' && (!thinking || premoves);
    scene.setOnSquare(active ? onSquare : null);
    if (!premoves || phase !== 'playing') clearPremove();
    if (phase !== 'playing') {
      scene.setInput(EMPTY_INPUT);
      if (scene.promotion) scene.answerPromotion(null);
    }
  }, [phase, thinking, premoves]);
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
    const fen = rulesOf(store.moves).fen();
    store.setThinking(true);
    Promise.all([aiEngine().bestMove(fen, level, ac.signal), delay(MIN_THINK_MS, ac.signal)])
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
function onSquare(square: string) {
  const { phase, moves, me, thinking } = useAiStore.getState();
  if (phase !== 'playing') return;
  if (thinking || turnOf(moves) !== me) {
    if (premovesEnabled()) premoveClick(rulesOf(moves).fen(), me, square);
    return;
  }
  const scene = useBoardStore.getState();
  const r = clickSquare(rulesOf(moves), me, scene.input, square);
  scene.setInput(r.input);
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

function SetupCard() {
  const level = useAiStore((s) => s.level);
  const colorChoice = useAiStore((s) => s.colorChoice);
  const store = useAiStore.getState();
  return (
    <div className="play-card" role="form" aria-label="Против ИИ">
      <h2>Против ИИ</h2>
      <p>Компьютер играет прямо в браузере, без сети. Часов нет — думайте сколько нужно.</p>
      <fieldset className="chips" aria-label="Уровень">
        <legend>Уровень</legend>
        {AI_LEVELS.map((l) => (
          <label key={l} className={`chip${level === l ? ' on' : ''}`}>
            <input type="radio" name="level" value={l} checked={level === l} onChange={() => store.setLevel(l)} />
            {AI_LEVEL_NAMES[l]}
          </label>
        ))}
      </fieldset>
      <fieldset className="chips" aria-label="Цвет">
        <legend>Цвет</legend>
        {COLOR_CHOICES.map((c) => (
          <label key={c.id} className={`chip${colorChoice === c.id ? ' on' : ''}`}>
            <input
              type="radio"
              name="color"
              value={c.id}
              checked={colorChoice === c.id}
              onChange={() => store.setColorChoice(c.id)}
            />
            {c.label}
          </label>
        ))}
      </fieldset>
      <div className="play-actions">
        <button type="button" className="btn primary" onClick={() => store.start()}>
          Начать партию
        </button>
        <Link className="btn" href="/">
          Назад
        </Link>
      </div>
    </div>
  );
}

function AiHud() {
  const myName = useProfile((s) => s.displayName);
  const myAvatar = useProfile((s) => s.avatar);
  const moves = useAiStore((s) => s.moves);
  const phase = useAiStore((s) => s.phase);
  const me = useAiStore((s) => s.me);
  const level = useAiStore((s) => s.level);
  const thinking = useAiStore((s) => s.thinking);
  const engineError = useAiStore((s) => s.engineError);
  const over = phase === 'over';
  const turn = turnOf(moves);
  const ai: Color = me === 'w' ? 'b' : 'w';
  const store = useAiStore.getState();
  const fen = useMemo(() => rulesOf(moves).fen(), [moves]);
  const material = useMaterial(fen);

  const status = over
    ? 'Партия окончена'
    : engineError
      ? 'ИИ не смог сделать ход'
      : turn === me
        ? 'Ваш ход'
        : 'ИИ думает…';

  return (
    <>
      <div className={`play-plate top${!over && turn === ai ? ' active' : ''}`} data-testid="plate-ai">
        <span className={`play-orb ${ai}`} aria-hidden />
        <span className="play-name">{AI_LEVEL_NAMES[level]}</span>
        <span className="play-rating">ИИ · уровень {level}</span>
        <PlateMaterial color={ai} material={material} />
        {thinking && (
          <span className="play-thinking" role="status">
            думает<span className="dots" aria-hidden />
          </span>
        )}
      </div>
      <div className={`play-plate bottom${!over && turn === me ? ' active' : ''}`} data-testid="plate-me">
        <span className={`play-orb ${me}`} aria-hidden />
        <Avatar id={myAvatar} size={30} />
        <span className="play-name">{myName}</span>
        <span className="play-you">вы</span>
        <span className="play-rating">{me === 'w' ? 'белые' : 'чёрные'}</span>
        <PlateMaterial color={me} material={material} />
      </div>

      <aside className="play-panel" aria-label="Партия">
        <p className="play-status" aria-live="polite">
          {status}
        </p>
        {engineError && !over && (
          <div className="play-offer" role="alert">
            Движок не ответил.
            <div className="play-actions">
              <button type="button" className="btn primary" onClick={() => store.retryEngine()}>
                Повторить
              </button>
            </div>
          </div>
        )}
        <ol className="play-moves">
          {pairs(moves.map((m) => m.san)).map(([w, b], i) => (
            <li key={i}>
              <span>{w}</span>
              <span>{b ?? ''}</span>
            </li>
          ))}
        </ol>
        <div className="play-buttons">
          {!over && <ResignButton onResign={() => store.resign()} />}
          <FlipButton />
        </div>
        {!over && <SettingsButton />}
      </aside>
    </>
  );
}

function ResultCard() {
  const result = useAiStore((s) => s.result);
  const endReason = useAiStore((s) => s.endReason);
  const me = useAiStore((s) => s.me);
  const store = useAiStore.getState();
  const { title, detail } = aiResultText(result, endReason, me);
  return (
    <div className="play-card local-result" role="dialog" aria-label="Итог партии">
      <h2>{title}</h2>
      {detail && <p>{detail}</p>}
      <div className="play-actions">
        <button type="button" className="btn primary" onClick={() => store.start()}>
          Ещё партию
        </button>
        <button type="button" className="btn" onClick={() => store.toSetup()}>
          Сменить уровень
        </button>
      </div>
    </div>
  );
}

function pairs(sans: string[]): [string, string | undefined][] {
  const out: [string, string | undefined][] = [];
  for (let i = 0; i < sans.length; i += 2) out.push([sans[i]!, sans[i + 1]]);
  return out;
}
