'use client';

import type { SkinRef } from '@chess/contract';
import { useEffect, useRef } from 'react';
import { DOUBLE_PRESS_MS } from '@/components/ui/pressGuard';
import { Modal, ModalClose, ModalTitle } from '@/components/ui/Modal';
import { useInventoryStore } from '@/features/inventory/inventoryStore';
import { isServerProgressActive, runAccountAction, useProgressSync } from '@/features/progress/progressSync';
import { playCoinSound } from '@/features/sound/sounds';
import { ALBUM_REWARDS, FULL_ALBUM, useAlbumRewards, type AlbumReward } from './albumRewards';
import { useAlbumStore } from './albumStore';

/** Следит за альбомом, выдаёт награды за 5, 10, 15 и 20 монстров и показывает их окна по очереди (CHE-206, CHE-303). */
export function AlbumRewardModal() {
  const owned = useAlbumStore((s) => s.owned);
  const syncReady = useProgressSync((s) => s.status === 'ready');
  const reward = useAlbumRewards((s) => ALBUM_REWARDS.find((r) => r.count === s.queue[0]));

  useEffect(() => useAlbumRewards.getState().claimDue(), [owned, syncReady]);

  return reward ? <RewardDialog reward={reward} /> : null;
}

function RewardDialog({ reward }: { reward: AlbumReward }) {
  const next = useAlbumRewards((s) => s.next);
  // Окно на всю очередь одно: фокус вернётся, когда закрыта последняя награда.
  const takeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    takeRef.current?.focus({ preventScroll: true });
    playCoinSound();
  }, [reward]);

  const { skin } = reward;
  // Считаем от последнего закрытия, чтобы частые нажатия не блокировали всю очередь.
  const closedAt = useRef<number | null>(null);
  const repeated = () => {
    const now = Date.now();
    if (closedAt.current !== null && now - closedAt.current < DOUBLE_PRESS_MS) return true;
    closedAt.current = now;
    return false;
  };
  const take = (equip = false) => {
    if (repeated()) return;
    if (equip && skin) {
      if (isServerProgressActive()) void runAccountAction({ type: 'equip_skin', skin: skin as SkinRef });
      else useInventoryStore.getState().equip(skin.category, skin.id);
    }
    next();
  };
  return (
    <Modal className="modal meta-modal reward-modal" testId="album-reward" onClose={next} ignoreCloseClick={repeated}>
      <ModalTitle className="meta-ribbon">
        <span>НАГРАДА АЛЬБОМА</span>
      </ModalTitle>
      <ModalClose art />
      <div className="modal-scroll">
        <p className="reward-why">Собрано монстров: {reward.count}</p>
        <img key={reward.count} className={`reward-art${skin ? ' skin' : ''}`} src={reward.image} alt="" draggable={false} />
        <b className="reward-title">{reward.title}</b>
        <p className="reward-note">
          {skin ? 'Уже в инвентаре' : 'Уже на счету'}
          {reward.count === FULL_ALBUM && '. В профиле появился значок «Полный альбом»'}
        </p>
      </div>
      <div className="reward-acts">
        {skin && (
          <button
            type="button"
            className="btn primary"
            onClick={() => take(true)}
          >
            Надеть сейчас
          </button>
        )}
        <button type="button" className={skin ? 'btn' : 'btn primary'} data-autofocus ref={takeRef} onClick={() => take()}>
          Забрать
        </button>
      </div>
    </Modal>
  );
}
