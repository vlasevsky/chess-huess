'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { bgArtUrl } from '@/components/board/BoardBackground';
import { preloadImage } from '@/components/board/preloadAssets';
import { boardArtUrl } from '@/components/board/theme';
import { trapFocus } from '@/components/ui/focusTrap';
import { useAlbumStore } from '@/features/album/albumStore';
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

const TABS: readonly { id: SkinCategory; title: string; items: readonly SkinItem[] }[] = [
  { id: 'board', title: 'Доски', items: BOARD_SKINS },
  { id: 'pieces', title: 'Фигуры', items: PIECE_SKINS },
  { id: 'background', title: 'Фоны', items: BG_SKINS },
];

/** Модалка «Инвентарь»: вкладки Доски / Фигуры / Фоны (CHE-205, CHE-295). Каждое открытие начинается с досок. */
export function InventoryModal() {
  const open = useInventoryStore((s) => s.open);
  return open ? <InventoryDialog /> : null;
}

/** Карточка скина: выбран, куплен, продаётся за Мозги или открывается через альбом (CHE-295). */
export function SkinCard({
  item,
  category,
  active,
  owned,
  previewing = false,
  onPick,
  onPreview,
}: {
  item: SkinItem;
  category: SkinCategory;
  active: boolean;
  owned: boolean;
  previewing?: boolean;
  onPick: () => void;
  onPreview?: () => void;
}) {
  const locked = !owned && item.albumMonsters !== undefined;
  return (
    <div
      className={`inv-item${active ? ' active' : ''}${previewing ? ' previewing' : ''}${locked ? ' locked' : ''}`}
      role="group"
      aria-label={item.name}
      data-testid={`inv-${category}-${item.id}`}
    >
      <span className="inv-thumb">
        <img src={item.previewImg} alt="" draggable={false} />
        {locked && <LockArt />}
        {previewing && <span className="inv-preview-pill">Примерка</span>}
      </span>
      <b className="inv-name">{item.name}</b>
      <div className="inv-card-acts">
        {active ? (
          <button type="button" className="inv-btn selected" disabled>
            ✓ Выбрано
          </button>
        ) : owned ? (
          <button type="button" className="inv-btn choose" onClick={onPick}>
            Применить
          </button>
        ) : locked ? (
          <button type="button" className="inv-btn album" onClick={onPick}>
            Альбом: {item.albumMonsters} монстров
          </button>
        ) : (
          <button type="button" className="inv-btn buy" onClick={onPick}>
            <img src="/assets/theme/monsters/brain-icon.png" alt="" width={18} height={18} draggable={false} />
            Купить за {item.price}
          </button>
        )}
        {!active && onPreview && (
          <button
            type="button"
            className={`inv-btn preview${previewing ? ' on' : ''}`}
            aria-pressed={previewing}
            onClick={onPreview}
          >
            {previewing ? 'Снять примерку' : 'Примерить'}
          </button>
        )}
      </div>
    </div>
  );
}

/** Золотой замок поверх превью награды альбома. */
function LockArt() {
  return (
    <svg className="inv-lock" viewBox="0 0 48 60" aria-hidden>
      <path d="M12,28 V18 a12,12 0 0 1 24,0 V28" fill="none" stroke="#232B3D" strokeWidth="11" />
      <path d="M12,28 V18 a12,12 0 0 1 24,0 V28" fill="none" stroke="#C3CCD8" strokeWidth="6" />
      <rect x="3" y="25" width="42" height="32" rx="7" fill="#F9C22E" stroke="#232B3D" strokeWidth="3" />
      <path d="M8,31 h32" stroke="#FFE68A" strokeWidth="3" strokeLinecap="round" />
      <path d="M24,37 a4.5,4.5 0 0 1 2.5,8.2 V50 h-5 v-4.8 a4.5,4.5 0 0 1 2.5,-8.2 z" fill="#232B3D" />
    </svg>
  );
}

function InventoryDialog() {
  const setOpen = useInventoryStore((s) => s.setOpen);
  const board = useInventoryStore((s) => s.board);
  const pieces = useInventoryStore((s) => s.pieces);
  const background = useInventoryStore((s) => s.background);
  const preview = useInventoryStore((s) => s.preview);
  const setPreview = useInventoryStore((s) => s.setPreview);
  const clearPreview = useInventoryStore((s) => s.clearPreview);
  const ownedBoards = useInventoryStore((s) => s.ownedBoards);
  const ownedPieces = useInventoryStore((s) => s.ownedPieces);
  const ownedBackgrounds = useInventoryStore((s) => s.ownedBackgrounds);
  const equip = useInventoryStore((s) => s.equip);
  const buyAndEquip = useInventoryStore((s) => s.buyAndEquip);
  const brains = useBrainStore((s) => s.balance);
  const setShopOpen = useBrainStore((s) => s.setShopOpen);

  const [notice, setNotice] = useState<string | null>(null);
  const [confirmBuy, setConfirmBuy] = useState<{ category: SkinCategory; item: SkinItem } | null>(null);
  const [tab, setTab] = useState<SkinCategory>('board');
  const buyingRef = useRef(false);
  const tabsId = useId();
  const titleId = useId();
  const confirmTitleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    return () => {
      useInventoryStore.getState().clearPreview();
      back?.focus?.();
    };
  }, []);

  // Арт досок и фонов грузим при открытии, чтобы скин применялся сразу, без пустого кадра.
  useEffect(() => {
    for (const b of BOARD_SKINS) if (b.id !== 'cyan') preloadImage(boardArtUrl(b.id));
    for (const b of BG_SKINS) if (b.id !== 'light') preloadImage(bgArtUrl(b.id));
  }, []);

  const selected: Record<SkinCategory, string> = { board, pieces, background };
  const ownedIds: Record<SkinCategory, readonly string[]> = {
    board: ownedBoards,
    pieces: ownedPieces,
    background: ownedBackgrounds,
  };
  const isOwned = (category: SkinCategory, id: string) => ownedIds[category].includes(id);
  const current = TABS.find((t) => t.id === tab)!;
  const activeItem = current.items.find((x) => x.id === selected[tab]);
  const previewId = preview[tab];
  const previewItem = previewId ? current.items.find((x) => x.id === previewId) : null;
  const hasAnyPreview = Boolean(preview.board || preview.pieces || preview.background);

  /** Стрелки, Home и End листают вкладки: фокус переходит вместе с выбором. */
  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = TABS.findIndex((t) => t.id === tab);
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1 + TABS.length, Home: 0, End: TABS.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = TABS[to % TABS.length]!.id;
    setTab(next);
    document.getElementById(`${tabsId}-${next}`)?.focus();
  };

  const handleTogglePreview = (category: SkinCategory, item: SkinItem) => {
    if (preview[category] === item.id) {
      setPreview(category, null);
    } else {
      setPreview(category, item.id);
    }
  };

  const handleClickItem = (category: SkinCategory, item: SkinItem) => {
    if (isOwned(category, item.id) || (item.price === 0 && item.albumMonsters === undefined)) {
      equip(category, item.id);
      return;
    }
    if (item.albumMonsters !== undefined) {
      setOpen(false);
      useAlbumStore.getState().setOpen(true);
      return;
    }
    buyingRef.current = false;
    setConfirmBuy({ category, item });
  };

  const handleConfirmPurchase = () => {
    if (!confirmBuy || buyingRef.current) return;
    const { category, item } = confirmBuy;
    if (brains < item.price) {
      setConfirmBuy(null);
      setOpen(false);
      setShopOpen(true);
      return;
    }
    buyingRef.current = true;
    const res = buyAndEquip(category, item.id);
    setConfirmBuy(null);
    buyingRef.current = false;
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

  const canAffordConfirm = confirmBuy ? brains >= confirmBuy.item.price : false;
  const remainingAfterBuy = confirmBuy ? brains - confirmBuy.item.price : 0;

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

          <p className={`buy-confirm-balance${canAffordConfirm ? '' : ' short'}`} data-testid="buy-confirm-balance">
            {canAffordConfirm
              ? `Стоимость: ${confirmBuy.item.price} · Останется: ${remainingAfterBuy} мозгов`
              : `Стоимость: ${confirmBuy.item.price} · Не хватает: ${confirmBuy.item.price - brains} мозгов (баланс: ${brains})`}
          </p>

          <div className="buy-confirm-acts">
            <button type="button" className="btn buy-yes-btn" onClick={handleConfirmPurchase}>
              {canAffordConfirm ? `✓ Купить за ${confirmBuy.item.price}` : 'Пополнить мозги'}
            </button>
            <button type="button" className="btn buy-no-btn" onClick={() => setConfirmBuy(null)}>
              ✕ Отмена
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

          <div className="inv-tabs" role="tablist" aria-label="Что выбрать" onKeyDown={onTabKey}>
            {TABS.map((t) => (
              <button
                key={t.id}
                id={`${tabsId}-${t.id}`}
                type="button"
                role="tab"
                className={`inv-tab inv-tab-${t.id}`}
                aria-selected={t.id === tab}
                aria-controls={`${tabsId}-panel`}
                tabIndex={t.id === tab ? 0 : -1}
                onClick={() => setTab(t.id)}
              >
                {t.title}
              </button>
            ))}
          </div>

          <div className="inv-summary" data-testid="inv-summary">
            <span>
              Выбрано: <b>{activeItem?.name}</b>
            </span>
            {previewItem && (
              <span className="inv-summary-preview">
                · Примерка: <b>{previewItem.name}</b>
              </span>
            )}
            {hasAnyPreview && (
              <button type="button" className="inv-reset-preview" onClick={clearPreview}>
                Сбросить примерку
              </button>
            )}
          </div>

          {/* key: у новой вкладки прокрутка начинается сверху. */}
          <div key={tab} className="inv-grid" role="tabpanel" id={`${tabsId}-panel`} aria-labelledby={`${tabsId}-${tab}`}>
            {current.items.map((item) => (
              <SkinCard
                key={item.id}
                item={item}
                category={tab}
                active={selected[tab] === item.id}
                owned={isOwned(tab, item.id)}
                previewing={preview[tab] === item.id}
                onPick={() => handleClickItem(tab, item)}
                onPreview={() => handleTogglePreview(tab, item)}
              />
            ))}
          </div>

          <div className="meta-foot inv-foot">
            <button type="button" className="btn primary meta-cta" onClick={() => setOpen(false)}>
              {hasAnyPreview ? 'Закрыть без примерки' : 'Готово'}
            </button>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
