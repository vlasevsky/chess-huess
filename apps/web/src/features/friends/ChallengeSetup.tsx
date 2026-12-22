'use client';

import type { PlayerInfo } from '@chess/contract';
import { useEffect } from 'react';
import { PanelBody, PanelFoot } from '@/components/layout/AppShell';
import { Avatar } from '@/components/profile/Avatar';
import { useAction } from '@/components/friends/useAction';
import { AlertIcon, BackIcon } from '@/components/ui/icons';
import { useHome } from '@/features/home/homeStore';
import { ColorPicker, TimePicker } from '@/features/home/pickers';
import { presetById } from '@/features/local/clock';
import { challengeError } from './errors';
import { useFriends } from './friendStore';

/** Вызов друга: цвет и время. Настройки те же, что у игры по ссылке. Ожидание ответа показывают уведомления. */
export function ChallengeSetup({ player, onBack }: { player: PlayerInfo; onBack: () => void }) {
  const color = useHome((s) => s.friendColor);
  const preset = useHome((s) => s.friendPreset);
  const set = useHome((s) => s.set);
  const online = useFriends((s) => s.data.friends.find((f) => f.player.id === player.id)?.online ?? false);
  const { busy, error, run } = useAction(challengeError);

  useEffect(() => {
    void useHome.persist.rehydrate();
  }, []);

  const send = async () => {
    const timeControl = presetById(preset)?.timeControl ?? null;
    if (await run(() => useFriends.getState().challenge({ playerId: player.id, color, timeControl }))) onBack();
  };

  return (
    <div className="panel-form" role="form" aria-label="Вызов на партию">
      <PanelBody>
        <button type="button" className="back" onClick={onBack}>
          <BackIcon />
          Назад
        </button>
        <header className="player-card">
          <Avatar id={player.avatar} size={60} />
          <div className="player-who">
            <h1 className="h2">{player.displayName}</h1>
            <p>
              <OnlineStatus online={online} />
            </p>
          </div>
        </header>
        <ColorPicker value={color} onChange={(friendColor) => set({ friendColor })} disabled={busy} />
        <TimePicker value={preset} onChange={(friendPreset) => set({ friendPreset })} disabled={busy} />
        {error && (
          <div className="notice" role="alert">
            <AlertIcon />
            <div>
              <b>Вызов не отправлен</b>
              <p>{error}</p>
            </div>
          </div>
        )}
        <p className="hint-text">
          {online
            ? 'Вызов действует 5 минут. Партия начнётся, как только друг согласится.'
            : 'Друга сейчас нет на сайте. Он увидит вызов, если зайдёт в ближайшие 5 минут.'}
        </p>
      </PanelBody>
      <PanelFoot>
        <button type="button" className="btn primary block" disabled={busy} aria-busy={busy} onClick={() => void send()}>
          {busy && <span className="spin" aria-hidden />}
          {busy ? 'Отправляем…' : 'Вызвать'}
        </button>
      </PanelFoot>
    </div>
  );
}

export function OnlineStatus({ online }: { online: boolean }) {
  return (
    <span className="fr-status">
      <span className={`presence${online ? ' online' : ''}`} aria-hidden /> {online ? 'в сети' : 'не в сети'}
    </span>
  );
}
