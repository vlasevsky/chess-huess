'use client';

import { useEffect, useId, useRef, type MouseEvent, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { trapFocus } from '@/components/ui/focusTrap';
import { DOUBLE_PRESS_MS } from '@/components/ui/pressGuard';
import { useInventoryStore } from '@/features/inventory/inventoryStore';
import { playCoinSound } from '@/features/sound/sounds';
import { ALBUM_REWARDS, FULL_ALBUM, useAlbumRewards, type AlbumReward } from './albumRewards';
import { useAlbumStore } from './albumStore';

/** Следит за альбомом, выдаёт награды за 5, 10, 15 и 20 монстров и показывает их окна по очереди (CHE-206). */
export function AlbumRewardModal() {
  const owned = useAlbumStore((s) => s.owned);
  const reward = useAlbumRewards((s) => ALBUM_REWARDS.find((r) => r.count === s.queue[0]));

  useEffect(() => useAlbumRewards.getState().claimDue(), [owned]);

  return reward ? <RewardDialog reward={reward} /> : null;
}

function RewardDialog({ reward }: { reward: AlbumReward }) {
  const next = useAlbumRewards((s) => s.next);
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  // Фокус возвращается, когда закрыто последнее окно очереди.
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    return () => back?.focus?.();
  }, []);
  useEffect(() => {
    dialogRef.current?.focus();
    playCoinSound();
  }, [reward]);

  // Кнопки те же у всей очереди: двойное нажатие не должно закрыть следующую награду непрочитанной. Срок идёт от прошлого
  // закрытия, а не от нажатия, как в `usePressGuard`: иначе частые нажатия продлевали бы его и окно не закрывалось.
  const closedAt = useRef(0);
  const { skin } = reward;
  const take = (e: MouseEvent | PointerEvent, equip = false) => {
    if (e.detail === 2 || Date.now() - closedAt.current < DOUBLE_PRESS_MS) return;
    closedAt.current = Date.now();
    if (equip && skin) useInventoryStore.getState().equip(skin.category, skin.id);
    next();
  };
  return createPortal(
    <div className="scrim modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && take(e)}>
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="modal meta-modal reward-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="album-reward"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            next();
          }
          if (e.key === 'Tab') trapFocus(e, dialogRef.current);
        }}
      >
        <h2 className="meta-ribbon" id={titleId}>
          <span>НАГРАДА АЛЬБОМА</span>
        </h2>
        <button type="button" className="meta-close" aria-label="Закрыть" onClick={(e) => take(e)}>
          ✕
        </button>
        <p className="reward-why">Собрано монстров: {reward.count}</p>
        <img key={reward.count} className={`reward-art${skin ? ' skin' : ''}`} src={reward.image} alt="" draggable={false} />
        <b className="reward-title">{reward.title}</b>
        <p className="reward-note">
          {skin ? 'Уже в инвентаре' : 'Уже на счету'}
          {reward.count === FULL_ALBUM && '. В профиле появился значок «Полный альбом»'}
        </p>
        <div className="reward-acts">
          {skin && (
            <button type="button" className="btn primary" onClick={(e) => take(e, true)}>
              Надеть сейчас
            </button>
          )}
          <button type="button" className={skin ? 'btn' : 'btn primary'} onClick={(e) => take(e)}>
            Забрать
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
