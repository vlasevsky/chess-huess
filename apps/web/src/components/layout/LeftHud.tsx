'use client';

import { useEffect } from 'react';
import { useIsClient } from '@/components/profile/GuestBadge';
import { AlbumModal } from '@/features/album/AlbumModal';
import { AlbumRewardModal } from '@/features/album/AlbumRewardModal';
import { useAlbumStore } from '@/features/album/albumStore';
import { DailyBonusModal } from '@/features/daily/DailyBonusModal';
import { localDateKey, useDailyBonusStore } from '@/features/daily/dailyStore';
import { useToday } from '@/features/daily/useToday';
import { DailyTasksModal } from '@/features/dailyTasks/DailyTasksModal';
import { useDailyTasksStore } from '@/features/dailyTasks/dailyTasksStore';
import { applySkinsToDocument, useInventoryStore } from '@/features/inventory/inventoryStore';
import { InventoryModal } from '@/features/inventory/InventoryModal';
import { BrainCounter } from '@/features/shop/BrainShopModal';

let autoOpenedDailyForDate: string | null = null;

/**
 * Левая вертикальная панель мета-игр:
 * - Счётчик Мозгов (всегда виден, открывает магазин);
 * - Когда не идёт партия (`!playing`, в том числе на итоге и разборе): вертикально под ним 3 кнопки — Ежедневный бонус, Ежедневные задачи, Инвентарь;
 *   Альбом монстров — табличкой в левом нижнем углу, на узком экране четвёртой иконкой в том же ряду.
 * - При первом входе за день автоматически открывает Ежедневный бонус (в реальном браузере, не мешая автотестам);
 *   `hasPlates` (плашки игроков: итог, разбор, приглашение) — сам не открывается, на узком экране кнопки скрыты.
 */
export function LeftHud({ playing = false, hasPlates = false }: { playing?: boolean; hasPlates?: boolean }) {
  const client = useIsClient();
  const lastClaimDate = useDailyBonusStore((s) => s.lastClaimDate);
  const setDailyOpen = useDailyBonusStore((s) => s.setOpen);

  const taskDate = useDailyTasksStore((s) => s.date);
  const taskSolved = useDailyTasksStore((s) => s.solved);
  const setTasksOpen = useDailyTasksStore((s) => s.setModalOpen);

  const boardSkin = useInventoryStore((s) => s.board);
  const pieceSkin = useInventoryStore((s) => s.pieces);
  const bgSkin = useInventoryStore((s) => s.background);
  const setInventoryOpen = useInventoryStore((s) => s.setOpen);

  const albumUnseen = useAlbumStore((s) => s.unseen);
  const setAlbumOpen = useAlbumStore((s) => s.setOpen);

  const today = useToday();
  const bonusAvailable = client && lastClaimDate !== today;
  const taskAvailable = client && !(taskDate === today && taskSolved);

  // Синхронизируем выбранные скины с document.documentElement для мгновенного CSS-применения.
  useEffect(() => {
    applySkinsToDocument({ board: boardSkin, pieces: pieceSkin, background: bgSkin });
  }, [boardSkin, pieceSkin, bgSkin]);

  // Авто-открытие дейли-бонуса при первом входе за сутки (только в живом браузере и не во время партии).
  useEffect(() => {
    if (!client || playing || hasPlates) return;
    if (process.env.NODE_ENV === 'test') return;
    if (typeof navigator !== 'undefined' && navigator.webdriver) return;
    const key = localDateKey();
    if (autoOpenedDailyForDate === key) return;
    if (useDailyBonusStore.getState().lastClaimDate !== key) {
      autoOpenedDailyForDate = key;
      useDailyBonusStore.getState().setOpen(true);
    }
  }, [client, playing, hasPlates]);

  return (
    <>
      <div className={`left-hud${hasPlates ? ' has-plates' : ''}`}>
        <BrainCounter />
        {!playing && (
          <nav className="left-hud-nav" aria-label="Бонусы, задачи, инвентарь и альбом">
            <button
              type="button"
              className="hud-icon-btn"
              title="Ежедневный бонус"
              aria-label="Ежедневный бонус"
              data-testid="hud-daily-btn"
              onClick={() => setDailyOpen(true)}
            >
              <img src="/assets/theme/monsters/icon-daily.png?v=3" alt="" width={78} height={78} draggable={false} />
              <span className="hud-icon-lbl">Бонус</span>
              {bonusAvailable && <span className="hud-dot" aria-label="Доступна награда" />}
            </button>

            <button
              type="button"
              className="hud-icon-btn"
              title="Ежедневная задача"
              aria-label="Ежедневная задача"
              data-testid="hud-tasks-btn"
              onClick={() => setTasksOpen(true)}
            >
              <img src="/assets/theme/monsters/icon-tasks.png?v=3" alt="" width={78} height={78} draggable={false} />
              <span className="hud-icon-lbl">Задачи</span>
              {taskAvailable && <span className="hud-dot" aria-label="Доступна задача" />}
            </button>

            <button
              type="button"
              className="hud-icon-btn"
              title="Инвентарь и скины"
              aria-label="Инвентарь"
              data-testid="hud-inventory-btn"
              onClick={() => setInventoryOpen(true)}
            >
              <img src="/assets/theme/monsters/icon-inventory.png?v=3" alt="" width={78} height={78} draggable={false} />
              <span className="hud-icon-lbl">Скины</span>
            </button>

            <button
              type="button"
              className="hud-album-btn"
              title="Альбом монстров"
              aria-label="Альбом монстров"
              data-testid="hud-album-btn"
              onClick={() => setAlbumOpen(true)}
            >
              <img className="plaque" src="/assets/theme/album/button.webp" alt="" draggable={false} />
              <img className="icon" src="/assets/theme/album/icon.webp" alt="" draggable={false} />
              {client && albumUnseen && <span className="hud-dot" aria-label="Новый монстр" />}
            </button>
          </nav>
        )}
      </div>

      <DailyBonusModal />
      <DailyTasksModal />
      <InventoryModal />
      <AlbumModal />
      <AlbumRewardModal />
    </>
  );
}
