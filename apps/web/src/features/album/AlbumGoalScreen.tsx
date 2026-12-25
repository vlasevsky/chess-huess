'use client';

import { AI_LEVEL_NAMES, type AiLevel } from '@chess/contract';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { GameBoard } from '@/components/board/GameBoard';
import { ConfirmDialog } from '@/components/game/GameActions';
import { AppShell, PanelBody, PanelFoot } from '@/components/layout/AppShell';
import { AiAvatar } from '@/components/profile/Avatar';
import { useIsClient } from '@/components/profile/GuestBadge';
import { AlertIcon, BackIcon } from '@/components/ui/icons';
import { LockIcon } from '@/components/ui/LockIcon';
import { WaitNote } from '@/components/ui/WaitNote';
import { useAiStore } from '@/features/ai/aiStore';
import { AI_LEVEL_CASES, AI_LEVEL_NOTES } from '@/features/ai/texts';
import { presetById, type PresetId } from '@/features/game/clock';
import { useHome } from '@/features/home/homeStore';
import { ColorPicker, LevelPicker, TimePicker, type ColorChoice } from '@/features/home/pickers';
import { getSavedGamesSnapshot, getServerSavedGamesSnapshot, subscribeSavedGames } from '@/features/home/savedGame';
import { useCreateLink } from '@/features/online/useCreateLink';
import { useRated } from '@/features/rated/ratedStore';
import { rehydrate } from '@/features/shop/syncTabs';
import { monsterByNo, monsterImage, useAlbumStore } from './albumStore';
import { backToAlbum, watchGoal } from './goalNav';
import { monsterGoal, type MonsterGoal } from './goals';

/** Что нужно сделать. Обещаем только то, что проверяет игра. */
function goalText(goal: MonsterGoal, name: string): { what: string; note: string } {
  if (goal.kind === 'ai') return { what: `${name} откроется, когда вы победите ${AI_LEVEL_CASES[goal.level].against}.`, note: 'Ничья и поражение не считаются. Попыток сколько угодно.' };
  if (goal.kind === 'friend') return { what: `${name} откроется, когда вы доиграете партию с другом по ссылке.`, note: 'Побеждать не обязательно. Каждый должен сделать хотя бы один ход.' };
  return { what: `${name} откроется, если вы победите ИИ и разбор найдёт у вас «Блестящий» ход.`, note: 'Такой ход получается не в каждой партии. Уровень ИИ любой.' };
}

/**
 * Экран цели (CHE-297, docs/design/album.md): условие монстра и готовые настройки партии. Партию начинает игрок.
 * Выбор на этом экране разовый: настройки главной (`chess.home`) он не меняет.
 */
export function AlbumGoalScreen({ no }: { no: number }) {
  const monster = monsterByNo(no)!;
  const goal = monsterGoal(no)!;
  const router = useRouter();
  const client = useIsClient();
  const found = useAlbumStore((s) => s.owned.includes(no)) && client;
  const home = useHome();
  const [level, setLevel] = useState<AiLevel | null>(null);
  const [color, setColor] = useState<ColorChoice | null>(null);
  const [preset, setPreset] = useState<PresetId | null>(null);
  const [confirm, setConfirm] = useState(false);
  const { busy, error, create } = useCreateLink();
  const saved = useSyncExternalStore(subscribeSavedGames, getSavedGamesSnapshot, getServerSavedGamesSnapshot)[0];
  const search = useRated((s) => s.search !== null);
  const ratedGame = useRated((s) => s.gameId !== null);
  const started = useRef(false);
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    rehydrate(useHome);
    // Карточка с кнопкой исчезла: клавиатура и скринридер продолжают с заголовка.
    if (document.activeElement === document.body) title.current?.focus({ preventScroll: true });
    return watchGoal(no);
  }, [no]);

  const friend = goal.kind === 'friend';
  const aiLevel = goal.kind === 'ai' ? goal.level : (level ?? home.level);
  const chosenColor = color ?? (friend ? home.friendColor : home.aiColor);
  const chosenPreset = preset ?? home.friendPreset;
  const { what, note } = goalText(goal, monster.name);
  const wait = search
    ? 'Идёт поиск соперника. Отмените его, чтобы начать эту партию.'
    : ratedGame
      ? 'Идёт рейтинговая партия. Эту можно начать после неё.'
      : null;

  const startAi = () => {
    if (started.current) return;
    started.current = true;
    const ai = useAiStore.getState();
    ai.setLevel(aiLevel);
    ai.setColorChoice(chosenColor);
    ai.setPreset('none');
    ai.start();
    router.push('/ai');
  };
  const start = () => {
    if (friend) void create(chosenColor, presetById(chosenPreset)?.timeControl ?? null);
    else if (saved) setConfirm(true);
    else startAi();
  };
  const back = () => backToAlbum(no, router);

  return (
    <AppShell
      boardRole="preview"
      board={<GameBoard orientation={chosenColor === 'b' ? 'b' : 'w'} />}
      panelLabel="Монстр из альбома"
      panel={
        <div className="panel-form" role="form" aria-label={`Монстр ${monster.name}`}>
          <PanelBody>
            <button type="button" className="back" onClick={back}>
              <BackIcon />
              В альбом
            </button>
            <header className="goal-head">
              <span className="album-pic">
                <img src={found ? monsterImage(no) : '/assets/theme/album/locked.webp'} alt="" draggable={false} />
                {!found && (
                  <em>
                    <LockIcon />#{String(no).padStart(2, '0')}
                  </em>
                )}
              </span>
              <div>
                <h1 className="h2" ref={title} tabIndex={-1}>
                  {monster.name}
                </h1>
                <p className="goal-text" data-testid="goal-text">
                  {found ? `${monster.name} уже в альбоме.` : what}
                </p>
              </div>
            </header>
            {!found && (
              <>
                <p className="hint-text">{note}</p>
                {!friend && saved && (
                  <div className="offer" role="region" aria-label="Незаконченная партия">
                    <p>Продолжить партию</p>
                    <div className="row" style={{ alignItems: 'center' }}>
                      <span className="hint-text" style={{ flex: 1 }}>
                        {saved.title} · {saved.detail}
                      </span>
                      <Link className="btn gold" href={saved.href}>
                        Продолжить
                      </Link>
                    </div>
                  </div>
                )}
                {goal.kind === 'ai' && (
                  <div className="acc-card goal-rival" data-testid="goal-rival">
                    <AiAvatar level={goal.level} size={56} />
                    <div>
                      <b>
                        {AI_LEVEL_NAMES[goal.level]} · уровень {goal.level}
                      </b>
                      <p>{AI_LEVEL_NOTES[goal.level]} Партия без лимита времени.</p>
                    </div>
                  </div>
                )}
                {goal.kind === 'brilliant' && <LevelPicker level={aiLevel} onChange={setLevel} />}
                <ColorPicker value={chosenColor} onChange={setColor} disabled={busy} />
                {friend && <TimePicker value={chosenPreset} onChange={setPreset} disabled={busy} />}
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
            {found ? (
              <button type="button" className="btn primary block" onClick={back}>
                Открыть альбом
              </button>
            ) : (
              <>
                {wait && (
                  <p className="wait-note" role="status" data-testid="goal-wait">
                    {wait}
                  </p>
                )}
                <WaitNote text={busy ? 'Создаём ссылку…' : null} />
                <button type="button" className="btn primary block" disabled={busy || wait !== null} aria-busy={busy} onClick={start}>
                  {!friend ? 'Начать партию' : error ? 'Повторить' : 'Создать ссылку'}
                </button>
              </>
            )}
          </PanelFoot>
          {confirm && saved && (
            <ConfirmDialog
              title="Начать новую партию?"
              detail={`Незаконченная партия (${saved.detail}) будет потеряна.`}
              yesLabel="Да"
              noLabel="Нет"
              onYes={startAi}
              onNo={() => setConfirm(false)}
            />
          )}
        </div>
      }
    />
  );
}
