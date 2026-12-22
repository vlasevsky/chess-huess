'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { trapFocus } from '@/components/ui/focusTrap';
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
  const setOpen = useDailyBonusStore((s) => s.setOpen);
  const claimToday = useDailyBonusStore((s) => s.claimToday);

  const [countdown, setCountdown] = useState(() => formatCountdown(secondsUntilMidnight()));
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  const claimedToday = lastClaimDate === localDateKey();
  // Показываемый активный день: если сегодня уже забрали, показываем только что забранный день (streakDay - 1).
  const activeDay = claimedToday ? (streakDay === 1 ? 7 : streakDay - 1) : streakDay;

  useEffect(() => {
    if (!open) return;
    const back = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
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
        <img
          className="meta-header-img"
          src="/assets/theme/monsters/header-daily.png"
          alt="Ежедневный бонус"
          draggable={false}
        />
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
          <div className="shop-toast" role="status">
            {lastRewardText}
          </div>
        )}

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
                <div className="daily-card-head">
                  {r.isGrand ? 'ДЕНЬ 7 · ГЛАВНЫЙ ПРИЗ!' : `ДЕНЬ ${r.day}`}
                </div>
                {isToday && <span className="daily-badge-today">СЕГОДНЯ!</span>}
                <div className="daily-card-body">
                  <img src={r.image} alt="" draggable={false} />
                  <b className="daily-card-val">{r.label}</b>
                  {r.isGrand && <span className="daily-secret">СЕКРЕТНЫЙ ПРИЗ</span>}
                </div>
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
            className="btn primary meta-cta"
            // Главный приз случайный: после кнопки окно остаётся и показывает, какой скин открылся.
            onClick={() => claimAndClose(claimedToday || activeDay !== 7)}
          >
            {claimedToday ? 'ЗАКРЫТЬ' : 'ЗАБРАТЬ НАГРАДУ!'}
          </button>
          <span className="meta-timer">Следующая награда через {countdown}</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
