'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { trapFocus } from '@/components/ui/focusTrap';
import { usePressGuard } from '@/components/ui/pressGuard';
import { hasSecretMonster, useAlbumStore } from '@/features/album/albumStore';
import { NewMonsterNote } from '@/features/album/NewMonsterNote';
import { playCoinSound } from '@/features/sound/sounds';
import {
  DAILY_REWARDS,
  formatCountdown,
  localDateKey,
  secondsUntilMidnight,
  useDailyBonusStore,
} from './dailyStore';

/** Модалка «Ежедневный бонус» (7 дней): при закрытии или клике «Забрать награду!» автоматически начисляет награду за сегодня. */
export function DailyBonusModal() {
  const open = useDailyBonusStore((s) => s.open);
  const streakDay = useDailyBonusStore((s) => s.streakDay);
  const lastClaimDate = useDailyBonusStore((s) => s.lastClaimDate);
  const lastRewardText = useDailyBonusStore((s) => s.lastRewardText);
  const lastMonster = useDailyBonusStore((s) => s.lastMonster);
  // Все секретные найдены — 7-й день даёт только мозги, монстра не обещаем.
  const monsterLeft = useAlbumStore((s) => hasSecretMonster(s.owned));
  const setOpen = useDailyBonusStore((s) => s.setOpen);
  const claimToday = useDailyBonusStore((s) => s.claimToday);

  const [countdown, setCountdown] = useState(() => formatCountdown(secondsUntilMidnight()));
  const repeated = usePressGuard();
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  const claimedToday = lastClaimDate === localDateKey();
  // Показываемый активный день: если сегодня уже забрали, показываем только что забранный день (streakDay - 1).
  const activeDay = claimedToday ? (streakDay === 1 ? 7 : streakDay - 1) : streakDay;

  useEffect(() => {
    if (!open) return;
    const back = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    // На маленьком экране сетка дней прокручивается: сегодняшний день виден сразу (CHE-268).
    dialogRef.current?.querySelector('.daily-card.today')?.scrollIntoView?.({ block: 'nearest' });
    const id = window.setInterval(() => setCountdown(formatCountdown(secondsUntilMidnight())), 1000);
    return () => {
      window.clearInterval(id);
      back?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  const claimAndClose = (closeAfter: boolean) => {
    if (!claimedToday) {
      const msg = claimToday();
      if (msg) playCoinSound();
    }
    if (closeAfter) setOpen(false);
  };

  return createPortal(
    <div className="scrim modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && claimAndClose(true)}>
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="modal meta-modal daily-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="daily-bonus-modal"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            claimAndClose(true);
          }
          if (e.key === 'Tab') trapFocus(e, dialogRef.current);
        }}
      >
        <div className="daily-top" aria-hidden>
          <Confetti />
          <img className="daily-mon green" src="/assets/theme/daily/monster-green.webp" alt="" draggable={false} />
          <img className="daily-mon blue" src="/assets/theme/daily/monster-blue.webp" alt="" draggable={false} />
          <img className="daily-ribbon" src="/assets/theme/daily/ribbon.webp" alt="" draggable={false} />
          <svg className="daily-slogan" viewBox="0 0 420 34">
            <path id="daily-arc" d="M4,30 Q210,4 416,30" fill="none" />
            <text textAnchor="middle">
              <textPath href="#daily-arc" startOffset="50%">
                ЗАХОДИ КАЖДЫЙ ДЕНЬ И ПОЛУЧАЙ НАГРАДЫ!
              </textPath>
            </text>
          </svg>
        </div>
        <h2 className="visually-hidden" id={titleId}>
          Ежедневный бонус
        </h2>
        <button
          type="button"
          className="meta-close"
          aria-label="Закрыть"
          onClick={() => claimAndClose(true)}
        >
          ✕
        </button>

        {lastRewardText && claimedToday && (
          <div className="shop-toast daily-toast" role="status">
            {lastRewardText}
          </div>
        )}
        {lastMonster && claimedToday && <NewMonsterNote no={lastMonster} onOpen={() => setOpen(false)} />}

        <div className="daily-grid">
          {DAILY_REWARDS.map((r) => {
            const isPast = r.day < activeDay || (r.day === activeDay && claimedToday);
            const isToday = r.day === activeDay && !claimedToday;
            return (
              <div
                key={r.day}
                className={`daily-card${r.isGrand ? ' grand' : ''}${isToday ? ' today' : ''}${isPast ? ' claimed' : ''}`}
                data-testid={`daily-day-${r.day}`}
              >
                {r.isGrand && <img className="daily-grand-art" src={r.image} alt="" draggable={false} />}
                <div className="daily-card-head">{r.isGrand ? 'ДЕНЬ 7 • ГЛАВНЫЙ ПРИЗ!' : `ДЕНЬ ${r.day}`}</div>
                {isToday && <span className="daily-badge-today">СЕГОДНЯ!</span>}
                <div className="daily-card-body">
                  {!r.isGrand && <img src={r.image} alt="" draggable={false} />}
                  <b className="daily-card-val">{r.label}</b>
                  {r.isGrand && (monsterLeft || (isPast && lastMonster !== null)) && (
                    <b className="daily-card-val">
                      МОНСТР
                      <br />В АЛЬБОМ!
                    </b>
                  )}
                </div>
                {r.isGrand && <span className="daily-secret">СУПЕР ПРИЗ</span>}
                {isPast && (
                  <span className="daily-check" aria-label="Получено">
                    ✓
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <div className="meta-foot">
          <button
            type="button"
            className="daily-cta"
            // Главный приз случайный: после кнопки окно остаётся и показывает, какой монстр открылся.
            // Двойное нажатие не закрывает его раньше, чем монстра увидят.
            onClick={(e) => !repeated(e) && claimAndClose(claimedToday || activeDay !== 7)}
          >
            {claimedToday ? 'Закрыть' : 'Забрать награду'}
          </button>
          {!claimedToday && <span className="daily-auto-hint">Подарок начислится и при закрытии</span>}
          <span className="meta-timer">Следующая награда через {countdown}</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Конфетти за лентой, как на макете CHE-174. */
function Confetti() {
  return (
    <svg className="daily-confetti" viewBox="0 0 900 110">
      <g fill="#8FCFC0"><circle cx="70" cy="16" r="5" /><path d="M186,14 l10,4 l5,14 l-9,-4 z M874,48 l12,-9 l5,5 l-11,10 z" /></g>
      <g fill="#F2A0B5"><circle cx="232" cy="12" r="4" /><path d="M168,42 l17,5 l-2,6 l-17,-5 z M842,14 l12,-4 l-4,18 l-9,2 z" /></g>
      <g fill="#F6C667"><circle cx="668" cy="14" r="4" /><path d="M12,70 l3,10 l10,3 l-10,3 l-3,10 l-3,-10 l-10,-3 l10,-3 z M806,8 l2,7 l7,2 l-7,2 l-2,7 l-2,-7 l-7,-2 l7,-2 z" /></g>
      <g fill="#A9A3DB"><path d="M700,20 l9,-8 l3,4 l-10,13 z M884,74 l3,10 l10,3 l-10,3 l-3,10 l-3,-10 l-10,-3 l10,-3 z" /></g>
    </svg>
  );
}
