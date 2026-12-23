'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { BoardBackground } from '@/components/board/BoardBackground';
import { PanelPeekingMonster } from '@/components/board/PeekingMonsters';
import { FriendNotices } from '@/components/friends/FriendNotices';
import { FriendsLink } from '@/components/friends/FriendsLink';
import { GuestBadge } from '@/components/profile/GuestBadge';
import { useSettings } from '@/features/settings/settingsStore';
import { LeftHud } from './LeftHud';

/**
 * Общая раскладка Home, Lobby и Match (docs/design/home.md): фон-стол, слева колонка доски
 * (плашка соперника → доска → моя плашка), справа панель. При переходах доска не прыгает.
 */
export function AppShell({
  board,
  top,
  bottom,
  overlay,
  banner,
  dim = false,
  playing = false,
  boardRole = 'play',
  panel,
  panelLabel,
}: {
  board: ReactNode;
  /** Плашка соперника и его часы (пусто — место остаётся, доска не прыгает). */
  top?: ReactNode;
  /** Моя плашка и часы. */
  bottom?: ReactNode;
  /** Слой поверх окна доски: карточка итога. */
  overlay?: ReactNode;
  /** Баннер связи / первого хода — свисает с верхней кромки рамки, клетки не закрывает. */
  banner?: ReactNode;
  /** Затемнить доску (итог партии). */
  dim?: boolean;
  /** Идёт активная партия: слева остаётся только счётчик мозгов. */
  playing?: boolean;
  /**
   * Зачем экрану доска. На узком экране место дорого: `play` — во всю ширину, `preview` — уменьшена
   * (настройка партии), `decor` — скрыта (профиль, друзья: доска там только фон).
   */
  boardRole?: 'play' | 'preview' | 'decor';
  panel: ReactNode;
  panelLabel: string;
}) {
  return (
    <main className={`app board-${boardRole}`}>
      <BoardBackground />
      <LeftHud playing={playing} hasPlates={!!(top || bottom)} />
      <section className="stage" aria-label="Доска">
        <div className="board-col">
          <div className="plate-row top">{top}</div>
          <div className="board-box">
            {board}
            {dim && !overlay && <div className="board-dim" aria-hidden />}
            {banner !== undefined && (
              <div className="banner-slot" aria-live="polite">
                {banner}
              </div>
            )}
          </div>
          <div className="plate-row bottom">{bottom}</div>
        </div>
      </section>
      <aside className="panel" aria-label={panelLabel}>
        <PanelPeekingMonster />
        <PanelHead />
        <FriendNotices />
        {panel}
        {overlay && <div className="panel-over-layer">{overlay}</div>}
      </aside>
    </main>
  );
}

/** Шапка панели, одна на всех экранах: знак (на главную), звук и плашка гостя (профиль). */
export function PanelHead() {
  const sound = useSettings((s) => s.sound);
  return (
    <header className="panel-head">
      <Link className="brand" href="/">
        <img src="/assets/pieces/master-hall/wN.svg?v=2" alt="" width={26} height={26} />
        Chess-Huess
      </Link>
      <div className="head-actions">
        <FriendsLink />
        <Link className="sound-btn" href="/profile" aria-label="История и статистика" title="История и статистика">
          <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <circle cx="12" cy="12" r="9" />
            <polyline points="12 7 12 12 15.5 14" />
          </svg>
        </Link>
        <button
          type="button"
          className={`sound-btn${sound ? '' : ' muted'}`}
          aria-label={sound ? 'Выключить звук' : 'Включить звук'}
          aria-pressed={!sound}
          title={sound ? 'Выключить звук' : 'Включить звук'}
          onClick={() => useSettings.getState().setSound(!sound)}
        >
          <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M11 5L6 9H2v6h4l5 4V5z" />
            {sound ? (
              <>
                <path d="M15.5 8.5a5 5 0 0 1 0 7" />
                <path d="M19 5a10 10 0 0 1 0 14" />
              </>
            ) : (
              <>
                <line x1="22" y1="9" x2="16" y2="15" />
                <line x1="16" y1="9" x2="22" y2="15" />
              </>
            )}
          </svg>
        </button>
        <GuestBadge />
      </div>
    </header>
  );
}

/** Тело панели (прокручивается) и подвал, прибитый к низу. */
export function PanelBody({ children }: { children: ReactNode }) {
  return <div className="panel-body">{children}</div>;
}

export function PanelFoot({ children }: { children: ReactNode }) {
  return <footer className="panel-foot">{children}</footer>;
}
