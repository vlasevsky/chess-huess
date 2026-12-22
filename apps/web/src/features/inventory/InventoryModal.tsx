'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { bgArtUrl } from '@/components/board/BoardBackground';
import { preloadImage } from '@/components/board/preloadAssets';
import { boardArtUrl } from '@/components/board/theme';
import { trapFocus } from '@/components/ui/focusTrap';
import { useBrainStore } from '@/features/shop/brainStore';
import { playCoinSound } from '@/features/sound/sounds';
import {
  BG_SKINS,
  BOARD_SKINS,
  PIECE_SKINS,
  useInventoryStore,
  type SkinCategory,
  type SkinItem,
} from './inventoryStore';

const CATEGORY_ACCUSATIVE: Record<SkinCategory, string> = {
  board: 'ДОСКУ',
  pieces: 'НАБОР ФИГУР',
  background: 'ФОН',
};

/** Модалка «Инвентарь»: 3 колонки (Доски, Фигуры, Фоны) + поп-ап «ВЫ УВЕРЕНЫ?» перед покупкой за Мозги. */
export function InventoryModal() {
  const open = useInventoryStore((s) => s.open);
  const setOpen = useInventoryStore((s) => s.setOpen);
  const board = useInventoryStore((s) => s.board);
  const pieces = useInventoryStore((s) => s.pieces);
  const background = useInventoryStore((s) => s.background);
  const ownedBoards = useInventoryStore((s) => s.ownedBoards);
  const ownedPieces = useInventoryStore((s) => s.ownedPieces);
  const ownedBackgrounds = useInventoryStore((s) => s.ownedBackgrounds);
  const buyAndEquip = useInventoryStore((s) => s.buyAndEquip);
  const brains = useBrainStore((s) => s.balance);
  const setShopOpen = useBrainStore((s) => s.setShopOpen);

  const [notice, setNotice] = useState<string | null>(null);
  const [confirmBuy, setConfirmBuy] = useState<{ category: SkinCategory; item: SkinItem } | null>(null);
  const titleId = useId();
  const confirmTitleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const back = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    return () => back?.focus?.();
  }, [open]);

  // Арт досок и фонов грузим при открытии, чтобы скин применялся сразу, без пустого кадра.
  useEffect(() => {
    if (!open) return;
    for (const b of BOARD_SKINS) if (b.id !== 'cyan') preloadImage(boardArtUrl(b.id));
    for (const b of BG_SKINS) if (b.id !== 'light') preloadImage(bgArtUrl(b.id));
  }, [open]);

  if (!open) return null;

  const isOwned = (category: SkinCategory, id: string) =>
    category === 'board'
      ? ownedBoards.includes(id as typeof board)
      : category === 'pieces'
        ? ownedPieces.includes(id as typeof pieces)
        : ownedBackgrounds.includes(id as typeof background);

  const handleClickItem = (category: SkinCategory, item: SkinItem) => {
    if (isOwned(category, item.id) || item.price === 0) {
      buyAndEquip(category, item.id);
      return;
    }
    setConfirmBuy({ category, item });
  };

  const handleConfirmPurchase = () => {
    if (!confirmBuy) return;
    const { category, item } = confirmBuy;
    const res = buyAndEquip(category, item.id);
    setConfirmBuy(null);
    if (res === 'need_brains') {
      setNotice(`Не хватает мозгов (нужно ${item.price}, у вас ${brains}). Открываем магазин…`);
      window.setTimeout(() => {
        setNotice(null);
        setOpen(false);
        setShopOpen(true);
      }, 950);
      return;
    }
    if (res === 'ok') {
      playCoinSound();
      setNotice(`Куплен и применён скин «${item.name}»!`);
      window.setTimeout(() => setNotice(null), 2200);
    }
  };

  const renderColumn = (
    category: SkinCategory,
    title: string,
    accentClass: string,
    items: readonly SkinItem[],
    selectedId: string,
    ownedIds: readonly string[],
  ) => (
    <div className={`inv-col ${accentClass}`}>
      <div className="inv-col-pill">{title}</div>
      <div className="inv-list">
        {items.map((item) => {
          const owned = ownedIds.includes(item.id);
          const active = selectedId === item.id;
          return (
            <div key={item.id} className={`inv-item${active ? ' active' : ''}`} data-testid={`inv-${category}-${item.id}`}>
              <img className="inv-thumb" src={item.previewImg} alt="" width={54} height={54} draggable={false} />
              <div className="inv-meta">
                <b className="inv-name">{item.name}</b>
                {active ? (
                  <button type="button" className="inv-btn selected" disabled>
                    ✓ ВЫБРАНО
                  </button>
                ) : owned ? (
                  <button type="button" className="inv-btn choose" onClick={() => handleClickItem(category, item)}>
                    ВЫБРАТЬ
                  </button>
                ) : (
                  <button type="button" className="inv-btn buy" onClick={() => handleClickItem(category, item)}>
                    <img src="/assets/theme/monsters/brain-icon.png" alt="" width={16} height={16} draggable={false} />
                    {item.price}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  return createPortal(
    <div
      className="scrim modal-backdrop"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          if (confirmBuy) setConfirmBuy(null);
          else setOpen(false);
        }
      }}
    >
      {confirmBuy ? (
        <div
          ref={dialogRef}
          tabIndex={-1}
          className="modal meta-modal buy-confirm-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby={confirmTitleId}
          data-testid="inventory-buy-confirm"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setConfirmBuy(null);
            }
            if (e.key === 'Tab') trapFocus(e, dialogRef.current);
          }}
        >
          <img
            className="meta-header-img"
            src="/assets/theme/monsters/header-confirm.png"
            alt="Вы уверены?"
            draggable={false}
          />
          <h2 className="visually-hidden" id={confirmTitleId}>
            Вы уверены?
          </h2>
          <button type="button" className="meta-close" aria-label="Закрыть" onClick={() => setConfirmBuy(null)}>
            ✕
          </button>

          <p className="buy-confirm-q">
            КУПИТЬ {CATEGORY_ACCUSATIVE[confirmBuy.category]} «{confirmBuy.item.name.toUpperCase()}»?
          </p>

          <div className="buy-confirm-card">
            <img src={confirmBuy.item.previewImg} alt="" width={128} height={128} draggable={false} />
            <b className="buy-confirm-name">{confirmBuy.item.name}</b>
            <span className="buy-confirm-price">
              <img src="/assets/theme/monsters/brain-icon.png" alt="" width={22} height={22} draggable={false} />
              {confirmBuy.item.price}
            </span>
          </div>

          <div className="buy-confirm-acts">
            <button type="button" className="btn buy-yes-btn" onClick={handleConfirmPurchase}>
              ✓ ДА
            </button>
            <button type="button" className="btn buy-no-btn" onClick={() => setConfirmBuy(null)}>
              ✕ НЕТ
            </button>
          </div>
        </div>
      ) : (
        <div
          ref={dialogRef}
          tabIndex={-1}
          className="modal meta-modal inv-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          data-testid="inventory-modal"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setOpen(false);
            }
            if (e.key === 'Tab') trapFocus(e, dialogRef.current);
          }}
        >
          <img
            className="meta-header-img"
            src="/assets/theme/monsters/header-inventory.png"
            alt="Инвентарь"
            draggable={false}
          />
          <h2 className="visually-hidden" id={titleId}>
            Инвентарь
          </h2>
          <button type="button" className="meta-close" aria-label="Закрыть" onClick={() => setOpen(false)}>
            ✕
          </button>

          {notice && (
            <div className="shop-toast" role="status">
              {notice}
            </div>
          )}

          <div className="inv-grid">
            {renderColumn('board', 'ДОСКИ', 'inv-col-board', BOARD_SKINS, board, ownedBoards)}
            {renderColumn('pieces', 'ФИГУРЫ', 'inv-col-pieces', PIECE_SKINS, pieces, ownedPieces)}
            {renderColumn('background', 'ФОНЫ', 'inv-col-bg', BG_SKINS, background, ownedBackgrounds)}
          </div>

          <div className="meta-foot inv-foot">
            <button type="button" className="btn primary meta-cta" onClick={() => setOpen(false)}>
              СОХРАНИТЬ
            </button>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
