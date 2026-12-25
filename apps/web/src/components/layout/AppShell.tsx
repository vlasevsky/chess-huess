'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { BoardBackground } from '@/components/board/BoardBackground';
import { PanelPeekingMonster } from '@/components/board/PeekingMonsters';
import { FriendNotices } from '@/components/friends/FriendNotices';
import { FriendsLink } from '@/components/friends/FriendsLink';
import { GuestBadge } from '@/components/profile/GuestBadge';
import { Brand } from './Brand';
import { LeftHud } from './LeftHud';
import { PhoneHead } from './PhoneHead';
import { SoundButton } from './SoundButton';
import { usePhone } from './usePhone';

/** Экран с доской на телефоне стоя (CHE-245): что показать и куда ведёт «Назад» в шапке 44px. */
export interface PhoneScreen {
  /** `match` — партия без прокрутки; `moves` — разбор по ходам; `summary` — сводка разбора, без доски; `puzzle` — задача дня. */
  view: 'match' | 'moves' | 'summary' | 'puzzle';
  title: string;
  /** Свой возврат; без него «Назад» ведёт на главную. */
  onBack?: () => void;
  /** Вопрос перед уходом на главную: онлайн-часы продолжают идти. */
  leaveNote?: string;
}

/**
 * Общая раскладка Home, Lobby и Match (docs/design/home.md): фон-стол, слева колонка доски
 * (плашка соперника → доска → моя плашка), справа панель. При переходах доска не прыгает.
 */
export function AppShell({
  board,
  top,
  bottom,
  tools,
  overlay,
  banner,
  dim = false,
  playing = false,
  boardRole = 'play',
  phone,
  panel,
  panelLabel,
}: {
  board: ReactNode;
  /** Плашка соперника и его часы (пусто — место остаётся, доска не прыгает). */
  top?: ReactNode;
  /** Моя плашка и часы. */
  bottom?: ReactNode;
  /** Панель под доской на экране без плашек (свободная доска на главной): занимает место моей плашки. */
  tools?: ReactNode;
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
  /** Своя раскладка на телефоне стоя (styles/phone.css); без неё экран прокручивается, как на планшете. */
  phone?: PhoneScreen;
  panel: ReactNode;
  panelLabel: string;
}) {
  const screen = usePhone() ? phone : undefined;
  return (
    <main className={`app board-${boardRole}${screen ? ` phone phone-${screen.view}` : ''}`}>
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
          <div className="plate-row bottom">{bottom ?? tools}</div>
        </div>
      </section>
      <aside className="panel" aria-label={panelLabel}>
        <PanelPeekingMonster />
        {screen ? <PhoneHead {...screen} /> : <PanelHead />}
        {/* В партии на телефоне вызовы показывают меню «Ещё» и экран итога: доску и кнопки они не сдвигают. */}
        {screen?.view !== 'match' && <FriendNotices />}
        {panel}
        {overlay && <div className="panel-over-layer">{overlay}</div>}
      </aside>
    </main>
  );
}

/** Шапка панели, одна на всех экранах: знак (на главную), звук и плашка гостя (профиль). */
export function PanelHead() {
  return (
    <header className="panel-head">
      <Brand />
      <div className="head-actions">
        <FriendsLink />
        <Link className="sound-btn" href="/profile" aria-label="История и статистика" title="История и статистика">
          <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <circle cx="12" cy="12" r="9" />
            <polyline points="12 7 12 12 15.5 14" />
          </svg>
        </Link>
        <SoundButton />
        <GuestBadge />
      </div>
    </header>
  );
}

/** Тело панели (прокручивается) и подвал, прибитый к низу. */
export function PanelBody({ children }: { children: ReactNode }) {
  return <div className="panel-body">{children}</div>;
}

export function PanelFoot({ status, children }: { status?: string | null; children: ReactNode }) {
  return (
    <footer className="panel-foot">
      {/* Полоска висит над подвалом: место не занимает, поэтому кнопки не прыгают. */}
      {status !== undefined && (
        <p className="foot-status" role="status">
          {status && (
            <>
              <span className="spin" aria-hidden />
              {status}
            </>
          )}
        </p>
      )}
      {children}
    </footer>
  );
}
