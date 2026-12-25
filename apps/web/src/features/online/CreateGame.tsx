'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { GameBoard } from '@/components/board/GameBoard';
import { useBoardStore } from '@/components/board/game/boardStore';
import { AppShell, PanelBody, PanelFoot } from '@/components/layout/AppShell';
import { AlertIcon, BackIcon } from '@/components/ui/icons';
import { useAlive } from '@/components/ui/useAlive';
import { useHome } from '@/features/home/homeStore';
import { ColorPicker, TimePicker } from '@/features/home/pickers';
import { presetById } from '@/features/local/clock';
import { rehydrate } from '@/features/shop/syncTabs';
import { createOnlineGame } from './createGame';

/** /play — настройка онлайн-партии (цвет и время) → создать → лобби с ссылкой. Те же настройки, что на главной. */
export function CreateGame() {
  const router = useRouter();
  const color = useHome((s) => s.friendColor);
  const preset = useHome((s) => s.friendPreset);
  const set = useHome((s) => s.set);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const alive = useAlive();

  useEffect(() => {
    rehydrate(useHome);
    const board = useBoardStore.getState();
    board.setOnSquare(null);
    board.loadMoves([]);
  }, []);

  const submit = async () => {
    setBusy(true);
    setError(null);
    const r = await createOnlineGame(color, presetById(preset)?.timeControl ?? null, alive);
    if (!alive()) return;
    if (r.ok) router.push(`/play/${r.id}`);
    else {
      setError(r.error);
      setBusy(false);
    }
  };

  return (
    <AppShell
      boardRole="decor"
      board={<GameBoard orientation={color === 'b' ? 'b' : 'w'} />}
      panelLabel="Игра с другом"
      panel={
        <div className="panel-form" role="form" aria-label="Игра с другом">
          <PanelBody>
            <Link className="back" href="/">
              <BackIcon />
              Новая партия
            </Link>
            <div>
              <h1 className="h2">Игра с другом</h1>
              <p className="lede">Создайте партию и отправьте другу ссылку.</p>
            </div>
            <ColorPicker value={color} onChange={(friendColor) => set({ friendColor })} disabled={busy} />
            <TimePicker value={preset} onChange={(friendPreset) => set({ friendPreset })} disabled={busy} />
            {error && (
              <div className="notice" role="alert">
                <AlertIcon />
                <div>
                  <b>Не удалось создать ссылку</b>
                  <p>{error}</p>
                </div>
              </div>
            )}
          </PanelBody>
          <PanelFoot status={busy ? 'Создаём ссылку…' : null}>
            <button type="button" className="btn primary block" disabled={busy} aria-busy={busy} onClick={() => void submit()}>
              {error ? 'Повторить' : 'Создать ссылку'}
            </button>
          </PanelFoot>
        </div>
      }
    />
  );
}
