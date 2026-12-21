'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon } from '@/components/ui/icons';
import { trapFocus } from '@/components/ui/focusTrap';
import { useIsClient } from '@/components/profile/GuestBadge';
import { playCoinSound } from '@/features/sound/sounds';
import { BRAIN_PACKS, useBrainStore, type BrainPack } from './brainStore';

/** Бейдж валюты «Мозги» с плюсиком в левом верхнем углу экрана: клик открывает магазин. */
export function BrainCounter() {
  const balance = useBrainStore((s) => s.balance);
  const open = useBrainStore((s) => s.shopOpen);
  const setShopOpen = useBrainStore((s) => s.setShopOpen);
  const client = useIsClient();

  return (
    <>
      <button
        type="button"
        className="brain-pill"
        aria-haspopup="dialog"
        aria-label={`Мозги: ${client ? balance : 100}. Открыть магазин`}
        title="Магазин мозгов"
        data-testid="brain-counter"
        onClick={() => setShopOpen(true)}
      >
        <img src="/assets/theme/monsters/brain-icon.png" alt="" width={28} height={28} draggable={false} />
        <span className="brain-val">{client ? balance : 100}</span>
        <span className="brain-plus" aria-hidden>
          +
        </span>
      </button>
      {open && <BrainShopModal onClose={() => setShopOpen(false)} />}
    </>
  );
}

/** Модалка магазина валюты «Мозги» (3 варианта: мало, средне, много). */
export function BrainShopModal({ onClose }: { onClose: () => void }) {
  const balance = useBrainStore((s) => s.balance);
  const addBrains = useBrainStore((s) => s.addBrains);
  const [bought, setBought] = useState<string | null>(null);
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    return () => back?.focus?.();
  }, []);

  const buy = (pack: BrainPack) => {
    addBrains(pack.amount);
    playCoinSound();
    setBought(`+${pack.amount} мозгов начислено!`);
    window.setTimeout(() => setBought(null), 2200);
  };

  return createPortal(
    <div className="scrim modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="modal shop-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onClose();
          }
          if (e.key === 'Tab') trapFocus(e, dialogRef.current);
        }}
      >
        <header className="modal-head">
          <div className="shop-head-title">
            <img src="/assets/theme/monsters/brain-icon.png" alt="" width={32} height={32} draggable={false} />
            <div>
              <h2 className="h2" id={titleId}>
                Магазин мозгов
              </h2>
              <span className="shop-bal">
                Баланс: <b>{balance}</b>
              </span>
            </div>
          </div>
          <button type="button" className="x" aria-label="Закрыть" onClick={onClose}>
            <CloseIcon />
          </button>
        </header>

        <div className="modal-body">
          {bought && (
            <div className="shop-toast" role="status">
              {bought}
            </div>
          )}
          <div className="shop-packs">
            {BRAIN_PACKS.map((pack) => (
              <div key={pack.id} className={`shop-pack${pack.badge ? ' hit' : ''}`}>
                {pack.badge && <span className="shop-badge">{pack.badge}</span>}
                <img className="shop-pack-img" src={pack.image} alt="" draggable={false} />
                <b className="shop-pack-amount">+{pack.amount}</b>
                <span className="shop-pack-title">{pack.title}</span>
                <small className="shop-pack-sub">{pack.subtitle}</small>
                <button type="button" className={`btn block${pack.badge ? ' primary' : ''}`} onClick={() => buy(pack)}>
                  {pack.priceLabel}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
