'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { GameBoard } from '@/components/board/GameBoard';
import { useBoardStore } from '@/components/board/game/boardStore';
import { ConfirmDialog } from '@/components/game/GameActions';
import { AppShell, PanelBody, PanelFoot } from '@/components/layout/AppShell';
import { AlertIcon, CloseIcon, LinkIcon, OrbIcon } from '@/components/ui/icons';
import { useAccountDialog } from '@/features/account/accountDialog';
import { useSession } from '@/features/account/useSession';
import { useAiStore } from '@/features/ai/aiStore';
import { presetById } from '@/features/local/clock';
import { createOnlineGame } from '@/features/online/createGame';
import { useHome, type HomeMode } from './homeStore';
import { ColorPicker, LevelPicker, TimePicker } from './pickers';
import { clearSavedGames, getSavedGamesSnapshot, getServerSavedGamesSnapshot, subscribeSavedGames } from './savedGame';

const MODES: { id: HomeMode; icon: React.ReactNode; title: string; desc: string }[] = [
  { id: 'ai', icon: <OrbIcon />, title: 'Против ИИ', desc: '5 уровней сложности' },
  { id: 'friend', icon: <LinkIcon />, title: 'С другом по ссылке', desc: 'Партия по ссылке-приглашению' },
];

/** Главная (docs/design/home.md): доска в стартовой позиции, справа выбор режима и быстрый старт. */
export function HomeScreen() {
  const home = useHome();
  const router = useRouter();
  const session = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const saved = useSyncExternalStore(subscribeSavedGames, getSavedGamesSnapshot, getServerSavedGamesSnapshot);

  useEffect(() => {
    void useHome.persist.rehydrate();
    if (useHome.getState().mode !== 'ai' && useHome.getState().mode !== 'friend') {
      useHome.getState().set({ mode: 'ai' });
    }
    const board = useBoardStore.getState();
    board.setOnSquare(null);
  }, []);

  useEffect(() => {
    const board = useBoardStore.getState();
    const active = saved[0];
    if (active && active.moves.length > 0) {
      board.loadMoves(active.moves);
    } else {
      board.loadMoves([]);
    }
  }, [saved]);

  const mode: HomeMode = home.mode === 'friend' ? 'friend' : 'ai';
  const orientation = saved[0]
    ? saved[0].me
    : (mode === 'ai' && home.aiColor === 'b') || (mode === 'friend' && home.friendColor === 'b')
      ? 'b'
      : 'w';

  const startAiNow = () => {
    const ai = useAiStore.getState();
    ai.setLevel(home.level);
    ai.setColorChoice(home.aiColor);
    ai.start();
    router.push('/ai');
  };

  const start = async () => {
    if (mode === 'ai') {
      if (saved.length > 0) {
        setConfirmOverwrite(true);
        return;
      }
      startAiNow();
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

  const pick = (next: HomeMode) => {
    if (busy) return;
    setError(null);
    home.set({ mode: next });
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
              <div className="offer resume-card" role="region" aria-label="Незаконченная партия" data-testid="resume-card">
                <button
                  type="button"
                  className="resume-x"
                  aria-label="Сбросить незаконченную партию"
                  title="Сбросить незаконченную партию"
                  onClick={() => {
                    useAiStore.getState().toSetup();
                    clearSavedGames();
                  }}
                >
                  <CloseIcon size={15} />
                </button>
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
            <div className="modes" role="radiogroup" aria-label="Режим">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={mode === m.id}
                  className="mode"
                  aria-label={m.title}
                  aria-describedby={`mode-${m.id}-d`}
                  onClick={() => pick(m.id)}
                  onKeyDown={(e) => arrowRadio(e, MODES.map((x) => x.id), mode, pick)}
                  tabIndex={mode === m.id ? 0 : -1}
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
            {mode === 'ai' && (
              <>
                <LevelPicker level={home.level} onChange={(level) => home.set({ level })} />
                <ColorPicker value={home.aiColor} onChange={(aiColor) => home.set({ aiColor })} />
              </>
            )}
            {mode === 'friend' && (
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
          </PanelBody>
          <PanelFoot>
            <button type="button" className="btn primary block" disabled={busy} aria-busy={busy} onClick={() => void start()}>
              {busy && <span className="spin" aria-hidden />}
              {mode !== 'friend'
                ? 'Начать партию'
                : busy
                  ? 'Создаём ссылку…'
                  : error
                    ? 'Попробовать ещё раз'
                    : 'Создать ссылку'}
            </button>
            {session.status !== 'account' && (
              <p className="foot-note">
                <button type="button" className="link-btn" onClick={() => useAccountDialog.getState().openAuth('login')}>
                  {session.status === 'expired' ? 'Войти снова' : 'Войти в аккаунт'}
                </button>
              </p>
            )}
            <p className="foot-note">
              <Link href="/about">О проекте</Link>
              <Link href="/privacy">Конфиденциальность</Link>
              <Link href="/terms">Условия</Link>
            </p>
          </PanelFoot>
          {confirmOverwrite && saved[0] && (
            <ConfirmDialog
              title="Начать новую партию?"
              detail={`Незаконченная партия (${saved[0].detail}) будет потеряна.`}
              yesLabel="Да"
              noLabel="Нет"
              onYes={() => {
                setConfirmOverwrite(false);
                startAiNow();
              }}
              onNo={() => setConfirmOverwrite(false)}
            />
          )}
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
