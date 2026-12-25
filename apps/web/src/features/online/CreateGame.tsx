'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { GameBoard } from '@/components/board/GameBoard';
import { useBoardStore } from '@/components/board/game/boardStore';
import { AppShell, PanelBody, PanelFoot } from '@/components/layout/AppShell';
import { AlertIcon, BackIcon } from '@/components/ui/icons';
import { WaitNote } from '@/components/ui/WaitNote';
import { useHome } from '@/features/home/homeStore';
import { ColorPicker, TimePicker } from '@/features/home/pickers';
import { presetById } from '@/features/game/clock';
import { rehydrate } from '@/features/shop/syncTabs';
import { useCreateLink } from './useCreateLink';

/** /play — настройка онлайн-партии (цвет и время) → создать → лобби с ссылкой. Те же настройки, что на главной. */
export function CreateGame() {
  const color = useHome((s) => s.friendColor);
  const preset = useHome((s) => s.friendPreset);
  const set = useHome((s) => s.set);
  const { busy, error, create } = useCreateLink();

  useEffect(() => {
    rehydrate(useHome);
    const board = useBoardStore.getState();
    board.setOnSquare(null);
    board.loadMoves([]);
  }, []);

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
          <PanelFoot>
            <WaitNote text={busy ? 'Создаём ссылку…' : null} />
            <button
              type="button"
              className="btn primary block"
              disabled={busy}
              aria-busy={busy}
              onClick={() => void create(color, presetById(preset)?.timeControl ?? null)}
            >
              {error ? 'Повторить' : 'Создать ссылку'}
            </button>
          </PanelFoot>
        </div>
      }
    />
  );
}
