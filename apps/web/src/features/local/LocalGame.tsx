'use client';

import type { Color } from '@chess/contract';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { SceneLoader } from '@/components/scene/SceneLoader';
import { useSceneStore } from '@/components/scene/game/sceneStore';
import { SettingsButton } from '@/components/profile/GuestBadge';
import { PlateMaterial, useMaterial } from '@/components/game/Material';
import type { Material } from '@chess/chess-core';
import { AgreeDrawButton, ResignButton } from '@/components/game/GameActions';
import { choosePromotion } from '@/features/game/promotion';
import { clickSquare, EMPTY_INPUT } from '@/features/online/moveInput';
import { formatClock, LOW_TIME_MS, PRESETS, remaining } from './clock';
import { rulesOf, turnOf, useLocalStore } from './localStore';
import { localResultText, sideName } from './texts';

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

  useSceneSync();

  return (
    <section className="scene" aria-label="3D-сцена">
      {/* Pass & Play: белые всегда внизу, доска не поворачивается. */}
      <SceneLoader mode="play" orientation="w" />
      <div className="play-overlay">
        {loaded && phase === 'setup' && <SetupCard />}
        {phase !== 'setup' && <LocalHud />}
        {phase === 'over' && <ResultCard />}
      </div>
    </section>
  );
}

/** Сцена следует за ходами; белые всегда внизу, доска не поворачивается. */
function useSceneSync() {
  const moves = useLocalStore((s) => s.moves);
  const phase = useLocalStore((s) => s.phase);

  useEffect(() => {
    const scene = useSceneStore.getState();
    const target = moves.map((m) => [m.uci, m.san] as const);
    if (target.length === scene.ply + 1) scene.playMove(target.at(-1)!);
    else if (target.length !== scene.ply) scene.loadMoves(target);
  }, [moves]);

  useEffect(() => {
    const scene = useSceneStore.getState();
    scene.loadMoves([]);
    return () => {
      scene.setOnSquare(null);
      scene.setInput(EMPTY_INPUT);
      scene.reset();
    };
  }, []);

  useEffect(() => {
    const scene = useSceneStore.getState();
    scene.setOnSquare(phase === 'playing' ? onSquare : null);
    if (phase !== 'playing') {
      scene.setInput(EMPTY_INPUT);
      // Флаг, сдача или ничья во время выбора превращения — меню закрываем.
      if (scene.promotion) scene.answerPromotion(null);
    }
  }, [phase]);
}

/** Ход делает сторона, чья очередь: обе стороны за одной доской. */
function onSquare(square: string) {
  const { phase, moves } = useLocalStore.getState();
  if (phase !== 'playing') return;
  const scene = useSceneStore.getState();
  const rules = rulesOf(moves);
  const turn = rules.turn();
  const r = clickSquare(rules, turn, scene.input, square);
  scene.setInput(r.input);
  if (r.kind === 'move') useLocalStore.getState().move(r.uci);
  if (r.kind === 'promote') void promote(r.from, r.to, turn, moves.length);
}

async function promote(from: string, to: string, color: Color, ply: number) {
  const piece = await choosePromotion({ from, to, color });
  useSceneStore.getState().setInput(EMPTY_INPUT);
  const s = useLocalStore.getState();
  // Пока выбирали фигуру, партия могла кончиться (флаг) — тогда хода нет.
  if (piece && s.phase === 'playing' && s.moves.length === ply) s.move(from + to + piece);
}

function SetupCard() {
  const preset = useLocalStore((s) => s.preset);
  const store = useLocalStore.getState();
  return (
    <div className="play-card" role="form" aria-label="Вдвоём на одном экране">
      <h2>Вдвоём на одном экране</h2>
      <p>Ходите по очереди за одной доской. Часы стороны пойдут после её первого хода.</p>
      <fieldset className="chips" aria-label="Контроль времени">
        <legend>Контроль времени</legend>
        {PRESETS.map((p) => (
          <label key={p.id} className={`chip${preset === p.id ? ' on' : ''}`}>
            <input
              type="radio"
              name="preset"
              value={p.id}
              checked={preset === p.id}
              onChange={() => store.setPreset(p.id)}
            />
            {p.label}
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

function LocalHud() {
  const moves = useLocalStore((s) => s.moves);
  const phase = useLocalStore((s) => s.phase);
  const clock = useLocalStore((s) => s.clock);
  const camera = useSceneStore((s) => s.camera);
  const over = phase === 'over';
  const turn = turnOf(moves);
  const now = useTicker(!over && clock?.runningSince != null);
  const store = useLocalStore.getState();
  const clockOf = (c: Color) => (clock ? remaining(clock, c, turn, now) : null);
  const fen = useMemo(() => rulesOf(moves).fen(), [moves]);
  const material = useMaterial(fen);

  return (
    <>
      <Plate color="b" ms={clockOf('b')} active={!over && turn === 'b'} pos="top" material={material} />
      <Plate color="w" ms={clockOf('w')} active={!over && turn === 'w'} pos="bottom" material={material} />

      <aside className="play-panel" aria-label="Партия">
        <p className="play-status" aria-live="polite">
          {over ? 'Партия окончена' : `Ход ${turn === 'w' ? 'белых' : 'чёрных'}`}
        </p>
        <ol className="play-moves">
          {pairs(moves.map((m) => m.san)).map(([w, b], i) => (
            <li key={i}>
              <span>{w}</span>
              <span>{b ?? ''}</span>
            </li>
          ))}
        </ol>
        <div className="play-buttons">
          {!over && (
            <>
              <AgreeDrawButton onAgree={() => store.agreeDraw()} />
              <ResignButton onResign={() => store.resign()} />
            </>
          )}
          <button
            type="button"
            className="btn"
            aria-pressed={camera === 'top'}
            onClick={() => useSceneStore.getState().setCamera(camera === 'top' ? 'player' : 'top')}
          >
            Сверху
          </button>
          <SettingsButton />
        </div>
      </aside>
    </>
  );
}

function Plate({
  color,
  ms,
  active,
  pos,
  material,
}: {
  color: Color;
  ms: number | null;
  active: boolean;
  pos: 'top' | 'bottom';
  material: Material;
}) {
  const low = ms !== null && ms < LOW_TIME_MS;
  return (
    <div className={`play-plate ${pos}${active ? ' active' : ''}`} data-testid={`plate-${color}`}>
      <span className={`play-orb ${color}`} aria-hidden />
      <span className="play-name">{sideName(color)}</span>
      <PlateMaterial color={color} material={material} />
      {ms !== null && (
        <span
          className={`play-clock${low ? ' low' : ''}${low && active ? ' pulse' : ''}`}
          role="timer"
          aria-label={`Часы: ${sideName(color).toLowerCase()}`}
        >
          {formatClock(ms)}
        </span>
      )}
    </div>
  );
}

function ResultCard() {
  const result = useLocalStore((s) => s.result);
  const endReason = useLocalStore((s) => s.endReason);
  const flaggedSide = useLocalStore((s) => s.flaggedSide);
  const store = useLocalStore.getState();
  const title = localResultText(result, endReason, flaggedSide);
  return (
    <div className="play-card local-result" role="dialog" aria-label="Итог партии">
      <h2>{title}</h2>
      <div className="play-actions">
        <button type="button" className="btn primary" onClick={() => store.start()}>
          Новая партия
        </button>
        <button type="button" className="btn" onClick={() => store.toSetup()}>
          Сменить таймер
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
