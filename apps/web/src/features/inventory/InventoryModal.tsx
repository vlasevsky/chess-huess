'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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

/** Модалка «Инвентарь»: 3 колонки (Доски, Фигуры, Фоны) с покупкой за Мозги и мгновенным выбором. */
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
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const back = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    return () => back?.focus?.();
  }, [open]);

  if (!open) return null;

  const handleSelect = (category: SkinCategory, item: SkinItem) => {
    const res = buyAndEquip(category, item.id);
    if (res === 'need_brains') {
      setNotice(`Не хватает мозгов (нужно ${item.price}, у вас ${brains}). Открываем магазин…`);
      window.setTimeout(() => {
        setNotice(null);
        setOpen(false);
        setShopOpen(true);
      }, 900);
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
              <div
                className={`inv-thumb inv-thumb-${category}`}
                style={{
                  background:
                    category === 'board'
                      ? `repeating-conic-gradient(${item.previewBg} 0% 25%, ${item.previewAccent} 0% 50%) 50% / 16px 16px`
                      : `linear-gradient(135deg, ${item.previewBg} 0%, ${item.previewAccent} 100%)`,
                }}
                aria-hidden
              />
              <div className="inv-meta">
                <b className="inv-name">{item.name}</b>
                {active ? (
                  <button type="button" className="inv-btn selected" disabled>
                    ✓ ВЫБРАНО
                  </button>
                ) : owned ? (
                  <button type="button" className="inv-btn choose" onClick={() => handleSelect(category, item)}>
                    ВЫБРАТЬ
                  </button>
                ) : (
                  <button type="button" className="inv-btn buy" onClick={() => handleSelect(category, item)}>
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
    <div className="scrim modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && setOpen(false)}>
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
        <div className="meta-ribbon" id={titleId}>
          <span>ИНВЕНТАРЬ</span>
        </div>
        <button type="button" className="meta-close" aria-label="Закрыть" onClick={() => setOpen(false)}>
          ✕
        </button>

        <p className="meta-sub">ВЫБЕРИ СТИЛЬ ДОСКИ, ФИГУР И ФОНА!</p>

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

        <div className="meta-foot">
          <button type="button" className="btn primary meta-cta" onClick={() => setOpen(false)}>
            СОХРАНИТЬ
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
