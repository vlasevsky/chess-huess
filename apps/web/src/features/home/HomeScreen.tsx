'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { GameBoard } from '@/components/board/GameBoard';
import { useBoardStore } from '@/components/board/game/boardStore';
import { AppShell, PanelBody, PanelFoot } from '@/components/layout/AppShell';
import { AlertIcon, DuoIcon, LinkIcon, OrbIcon } from '@/components/ui/icons';
import { useAiStore } from '@/features/ai/aiStore';
import { presetById } from '@/features/local/clock';
import { useLocalStore } from '@/features/local/localStore';
import { createOnlineGame } from '@/features/online/createGame';
import { useHome, type HomeMode } from './homeStore';
import { ColorPicker, LevelPicker, TimePicker } from './pickers';
import { getSavedGamesSnapshot, getServerSavedGamesSnapshot, subscribeSavedGames } from './savedGame';
import { getLastGameSnapshot, getServerLastGameSnapshot, subscribeLastGame } from './lastGame';

const MODES: { id: HomeMode; icon: React.ReactNode; title: string; desc: string }[] = [
  { id: 'ai', icon: <OrbIcon />, title: 'Против ИИ', desc: '5 уровней сложности' },
  { id: 'friend', icon: <LinkIcon />, title: 'С другом по ссылке', desc: 'Партия по ссылке-приглашению' },
  { id: 'local', icon: <DuoIcon />, title: 'На одном экране', desc: 'Вдвоём, по очереди' },
];

/** Главная (docs/design/home.md): доска в стартовой позиции, справа выбор режима и быстрый старт. */
export function HomeScreen() {
  const home = useHome();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saved = useSyncExternalStore(subscribeSavedGames, getSavedGamesSnapshot, getServerSavedGamesSnapshot);
  const lastGame = useSyncExternalStore(subscribeLastGame, getLastGameSnapshot, getServerLastGameSnapshot);

  useEffect(() => {
    void useHome.persist.rehydrate();
    const board = useBoardStore.getState();
    board.setOnSquare(null);
    board.loadMoves([]);
  }, []);

  const orientation =
    (home.mode === 'ai' && home.aiColor === 'b') || (home.mode === 'friend' && home.friendColor === 'b') ? 'b' : 'w';

  const start = async () => {
    if (home.mode === 'ai') {
      const ai = useAiStore.getState();
      ai.setLevel(home.level);
      ai.setColorChoice(home.aiColor);
      ai.start();
      router.push('/ai');
    } else if (home.mode === 'local') {
      const local = useLocalStore.getState();
      local.setPreset(home.localPreset);
      local.start();
      router.push('/local');
    } else {
      setBusy(true);
      setError(null);
      const r = await createOnlineGame(home.friendColor, presetById(home.friendPreset)?.timeControl ?? null);
      if (r.ok) router.push(`/play/${r.id}`);
      else {
        setError(r.error);
        setBusy(false);
      }
    }
  };

  const pick = (mode: HomeMode) => {
    if (busy) return;
    setError(null);
    home.set({ mode });
  };

  return (
    <AppShell
      board={<GameBoard orientation={orientation} />}
      panelLabel="Новая партия"
      panel={
        <>
          <PanelBody>
            <div>
              <h1 className="h2">Новая партия</h1>
              <p className="lede">Выберите, с кем играть.</p>
            </div>
            {saved.length > 0 && (
              <div className="offer" role="region" aria-label="Незаконченная партия" data-testid="resume-card">
                <p>Продолжить партию</p>
                {saved.map((g) => (
                  <div key={g.mode} className="row" style={{ alignItems: 'center' }}>
                    <span className="hint-text" style={{ flex: 1 }}>
                      {g.title} · {g.detail}
                    </span>
                    <Link className="btn gold" href={g.href}>
                      Продолжить
                    </Link>
                  </div>
                ))}
              </div>
            )}
            {saved.length === 0 && lastGame && (
              <div className="offer" role="region" aria-label="Последняя партия" data-testid="last-game-card">
                <p>Последняя партия</p>
                <div className="row" style={{ alignItems: 'center' }}>
                  <span className="hint-text" style={{ flex: 1 }}>
                    {lastGame.title} · {lastGame.resultLabel} ({lastGame.movesMeta})
                  </span>
                  <Link className="btn" href={lastGame.href}>
                    Ещё раз
                  </Link>
                </div>
              </div>
            )}
            <div className="modes" role="radiogroup" aria-label="Режим">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={home.mode === m.id}
                  className="mode"
                  aria-label={m.title}
                  aria-describedby={`mode-${m.id}-d`}
                  onClick={() => pick(m.id)}
                  onKeyDown={(e) => arrowRadio(e, MODES.map((x) => x.id), home.mode, pick)}
                  tabIndex={home.mode === m.id ? 0 : -1}
                >
                  <span className="medal">{m.icon}</span>
                  <span>
                    <span className="t">{m.title}</span>
                    <span className="d" id={`mode-${m.id}-d`}>
                      {m.desc}
                    </span>
                  </span>
                  <span className="radio" aria-hidden />
                </button>
              ))}
            </div>
            {home.mode === 'ai' && (
              <>
                <LevelPicker level={home.level} onChange={(level) => home.set({ level })} />
                <ColorPicker value={home.aiColor} onChange={(aiColor) => home.set({ aiColor })} />
              </>
            )}
            {home.mode === 'friend' && (
              <>
                <ColorPicker value={home.friendColor} onChange={(friendColor) => home.set({ friendColor })} disabled={busy} />
                <TimePicker value={home.friendPreset} onChange={(friendPreset) => home.set({ friendPreset })} disabled={busy} />
                {error && (
                  <div className="notice" role="alert">
                    <AlertIcon />
                    <div>
                      <b>Не удалось создать ссылку</b>
                      <p>{error}</p>
                    </div>
                  </div>
                )}
              </>
            )}
            {home.mode === 'local' && (
              <TimePicker
                value={home.localPreset}
                onChange={(localPreset) => home.set({ localPreset })}
                hint="Ходите по очереди. Часы переключаются сами после каждого хода."
              />
            )}
          </PanelBody>
          <PanelFoot>
            <button type="button" className="btn primary block" disabled={busy} aria-busy={busy} onClick={() => void start()}>
              {busy && <span className="spin" aria-hidden />}
              {home.mode !== 'friend'
                ? 'Начать партию'
                : busy
                  ? 'Создаём ссылку…'
                  : error
                    ? 'Попробовать ещё раз'
                    : 'Создать ссылку'}
            </button>
            <p className="foot-note">
              <Link href="/about">О проекте</Link>
            </p>
          </PanelFoot>
        </>
      }
    />
  );
}

/** Стрелки внутри радиогруппы из кнопок (role="radio"): выбор и фокус на соседа. */
function arrowRadio<T extends string>(e: React.KeyboardEvent<HTMLElement>, ids: T[], current: T, pick: (id: T) => void) {
  const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
  if (!step) return;
  e.preventDefault();
  const next = ids[(ids.indexOf(current) + step + ids.length) % ids.length]!;
  pick(next);
  const group = e.currentTarget.parentElement;
  group?.querySelectorAll<HTMLElement>('[role="radio"]')[ids.indexOf(next)]?.focus();
}
