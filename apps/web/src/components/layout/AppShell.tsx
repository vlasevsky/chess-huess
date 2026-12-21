'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { BoardBackground } from '@/components/board/BoardBackground';
import { GuestBadge } from '@/components/profile/GuestBadge';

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
  panel: ReactNode;
  panelLabel: string;
}) {
  return (
    <main className="app">
      <BoardBackground />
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
        <PanelHead />
        {panel}
        {overlay && <div className="panel-over-layer">{overlay}</div>}
      </aside>
    </main>
  );
}

/** Шапка панели, одна на всех экранах: знак (на главную) и плашка гостя (профиль). */
export function PanelHead() {
  return (
    <header className="panel-head">
      <Link className="brand" href="/">
        <img src="/assets/pieces/master-hall/wN.png" alt="" width={26} height={26} />
        Chess-Huess
      </Link>
      <GuestBadge />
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
