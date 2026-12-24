'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon } from '@/components/ui/icons';
import { trapFocus } from '@/components/ui/focusTrap';
import { useIsClient } from '@/components/profile/GuestBadge';
import { hasSecretMonster, useAlbumStore } from '@/features/album/albumStore';
import { NewMonsterNote } from '@/features/album/NewMonsterNote';
import { playCoinSound } from '@/features/sound/sounds';
import { BRAIN_PACKS, START_BRAINS, useBrainStore, type BrainPack } from './brainStore';
import { brainsText } from './brainsText';
import { buyMonster, MONSTER_PRICE } from './buyMonster';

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
        aria-label={`Мозги: ${client ? balance : START_BRAINS}. Открыть магазин`}
        title="Магазин мозгов"
        data-testid="brain-counter"
        onClick={() => setShopOpen(true)}
      >
        <img src="/assets/theme/monsters/brain-icon.png" alt="" width={28} height={28} draggable={false} />
        <span className="brain-val">{client ? balance : START_BRAINS}</span>
        <span className="brain-plus" aria-hidden>
          +
        </span>
      </button>
      {open && <BrainShopModal onClose={() => setShopOpen(false)} />}
    </>
  );
}

/** Магазин мозгов (CHE-212): три набора мозгов и случайный секретный монстр за мозги. */
export function BrainShopModal({ onClose }: { onClose: () => void }) {
  const balance = useBrainStore((s) => s.balance);
  const addBrains = useBrainStore((s) => s.addBrains);
  const monsterLeft = useAlbumStore((s) => hasSecretMonster(s.owned));
  /** Последняя покупка: сколько мозгов начислено или номер монстра. */
  const [bought, setBought] = useState<{ brains: number } | { monster: number } | null>(null);
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    return () => back?.focus?.();
  }, []);

  // Плашка про мозги гаснет сама, а монстр остаётся: по нему переходят в альбом.
  useEffect(() => {
    if (!bought || 'monster' in bought) return;
    const id = window.setTimeout(() => setBought(null), 2200);
    return () => window.clearTimeout(id);
  }, [bought]);

  const buy = (pack: BrainPack) => {
    addBrains(pack.amount);
    playCoinSound();
    setBought({ brains: pack.amount });
  };

  const buyRandomMonster = () => {
    const monster = buyMonster();
    if (!monster) return;
    // Кнопка может стать неактивной и потерять фокус, а окно слушает Escape и Tab.
    dialogRef.current?.focus();
    playCoinSound();
    setBought({ monster: monster.no });
  };

  const missing = MONSTER_PRICE - balance;
  const monsterSub = !monsterLeft
    ? 'Секретные уже в альбоме'
    : missing > 0
      ? `Нужно ещё ${brainsText(missing)}`
      : 'Загадочный друг';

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
            <img src="/assets/theme/monsters/brain-icon.png" alt="" width={52} height={52} draggable={false} />
            <div>
              <h2 className="h2" id={titleId}>
                Магазин мозгов
              </h2>
              <span className="shop-bal">
                Баланс: <img src="/assets/theme/monsters/brain-icon.png" alt="" width={24} height={24} draggable={false} />
                <b data-testid="shop-balance">{balance}</b>
              </span>
            </div>
          </div>
          <div className="shop-status" role="status">
            {bought &&
              ('monster' in bought ? (
                <NewMonsterNote key={bought.monster} no={bought.monster} onOpen={onClose} />
              ) : (
                <div className="shop-toast">+{bought.brains} мозгов начислено!</div>
              ))}
          </div>
          <button type="button" className="x" aria-label="Закрыть" onClick={onClose}>
            <CloseIcon />
          </button>
        </header>

        <div className="modal-body">
          <div className="shop-packs">
            {BRAIN_PACKS.map((pack) => (
              <div key={pack.id} className={`shop-pack ${pack.id}`}>
                {pack.badge && <span className="shop-badge">{pack.badge}</span>}
                <span className="shop-pack-art">
                  {pack.id === 'medium' && <Rays />}
                  <img src={pack.image} alt="" width={460} height={410} draggable={false} />
                </span>
                <span className="shop-pack-text">
                  <b className="shop-pack-amount">+{pack.amount}</b>
                  <span className="shop-pack-title">{pack.title}</span>
                  <small className="shop-pack-sub">{pack.subtitle}</small>
                </span>
                <button
                  type="button"
                  className="shop-buy"
                  aria-label={`${pack.title}: ${pack.priceLabel}`}
                  onClick={() => buy(pack)}
                >
                  {pack.priceLabel}
                </button>
              </div>
            ))}
            <div className="shop-pack monster" data-testid="shop-monster">
              <span className="shop-pack-art">
                <img src="/assets/theme/shop/pack-monster.webp" alt="" width={460} height={410} draggable={false} />
              </span>
              <span className="shop-pack-text">
                <span className="shop-pack-title">Случайный монстр</span>
                <small className="shop-pack-sub" id={`${titleId}-monster`}>
                  {monsterSub}
                </small>
              </span>
              <button
                type="button"
                className="shop-buy"
                aria-label={monsterLeft ? `Случайный монстр: ${brainsText(MONSTER_PRICE)}` : undefined}
                aria-describedby={`${titleId}-monster`}
                disabled={!monsterLeft || missing > 0}
                onClick={buyRandomMonster}
              >
                {monsterLeft ? (
                  <>
                    {MONSTER_PRICE}
                    <img src="/assets/theme/monsters/brain-icon.png" alt="" width={30} height={30} draggable={false} />
                  </>
                ) : (
                  'Все собраны'
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Лучи и белые искры за банкой «ХИТ!», как на макете. */
function Rays() {
  const star = (x: number, y: number, r: number) =>
    `M${x},${y - r} Q${x},${y} ${x + r},${y} Q${x},${y} ${x},${y + r} Q${x},${y} ${x - r},${y} Q${x},${y} ${x},${y - r} z`;
  const rays = Array.from({ length: 12 }, (_, i) => {
    const at = (a: number) => `${50 + 60 * Math.cos(a)},${50 + 60 * Math.sin(a)}`;
    const a = (i * Math.PI) / 6;
    return `M50,50 L${at(a)} L${at(a + Math.PI / 12)} z`;
  });
  return (
    <svg viewBox="0 0 100 100" aria-hidden>
      <path className="rays" d={rays.join(' ')} />
      <path fill="#ffffff" d={[star(14, 22, 5), star(91, 50, 6), star(8, 82, 6), star(86, 78, 4)].join(' ')} />
    </svg>
  );
}
