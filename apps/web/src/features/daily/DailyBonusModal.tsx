'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { usePressGuard } from '@/components/ui/pressGuard';
import { ArtHead, Modal } from '@/components/ui/Modal';
import { DailyRibbon } from '@/components/ui/ModalRibbon';
import { hasSecretMonster, useAlbumStore } from '@/features/album/albumStore';
import { NewMonsterNote } from '@/features/album/NewMonsterNote';
import { GuestHintBanner } from '@/features/progress/GuestHintBanner';
import { isServerProgressActive, runAccountAction, useProgressSync } from '@/features/progress/progressSync';
import { playCoinSound } from '@/features/sound/sounds';
import { trackHomeEvent } from '@/features/home/experiments';
import {
  DAILY_REWARDS,
  formatCountdown,
  localDateKey,
  secondsUntilMidnight,
  useDailyBonusStore,
} from './dailyStore';

/** Модалка «Подарок дня» (7 дней): при закрытии или клике «Забрать награду!» автоматически начисляет награду за сегодня. */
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
  const [actionErr, setActionErr] = useState<string | null>(null);
  const busy = useProgressSync((s) => s.busy);
  const serverToday = useProgressSync((s) => s.serverToday);
  const hintId = useId();
  const repeated = usePressGuard();
  const gridRef = useRef<HTMLDivElement>(null);

  const effectiveToday = isServerProgressActive() && serverToday ? serverToday : localDateKey();
  const claimedToday = lastClaimDate === effectiveToday;
  // Показываемый активный день: если сегодня уже забрали, показываем только что забранный день (streakDay - 1).
  const activeDay = claimedToday ? (streakDay === 1 ? 7 : streakDay - 1) : streakDay;

  useEffect(() => {
    if (!open) return;
    // На маленьком экране сетка дней прокручивается: сегодняшний день виден сразу (CHE-268).
    gridRef.current?.querySelector('.daily-card.today')?.scrollIntoView?.({ block: 'nearest' });
    const id = window.setInterval(() => setCountdown(formatCountdown(secondsUntilMidnight())), 1000);
    return () => window.clearInterval(id);
  }, [open]);

  if (!open) return null;

  const claimAndClose = (closeAfter: boolean) => {
    if (!claimedToday) {
      if (isServerProgressActive()) {
        if (busy) return;
        setActionErr(null);
        void runAccountAction({ type: 'claim_bonus' }).then((res) => {
          if (!res) {
            setActionErr(useProgressSync.getState().actionError ?? 'Не удалось получить подарок дня.');
            return;
          }
          playCoinSound();
          useDailyBonusStore.setState({
            lastRewardText: `Получено +${res.brains} мозгов`,
            toastText: `Получено +${res.brains} мозгов`,
            lastMonster: res.monster,
          });
          if (closeAfter) setOpen(false);
        });
        return;
      }
      const msg = claimToday();
      if (msg) {
        playCoinSound();
        trackHomeEvent('bonus_claim', { day: streakDay });
      }
    }
    if (closeAfter) setOpen(false);
  };

  return (
    <Modal className="modal meta-modal daily-modal" testId="daily-bonus-modal" describedBy={claimedToday ? undefined : hintId} onClose={() => claimAndClose(true)}>
      <ArtHead title="Подарок дня">
        <div className="daily-top" aria-hidden>
          <Confetti />
          <img className="daily-mon green" src="/assets/theme/daily/monster-green.webp" alt="" draggable={false} />
          <img className="daily-mon blue" src="/assets/theme/daily/monster-blue.webp" alt="" draggable={false} />
          <DailyRibbon />
          <svg className="daily-slogan" viewBox="0 0 420 34">
            <path id="daily-arc" d="M4,30 Q210,4 416,30" fill="none" />
            <text textAnchor="middle">
              <textPath href="#daily-arc" startOffset="50%">
                ЗАХОДИТЕ КАЖДЫЙ ДЕНЬ ЗА НАГРАДАМИ!
              </textPath>
            </text>
          </svg>
        </div>
      </ArtHead>

      {lastRewardText && claimedToday && (
        <div className="shop-toast daily-toast" role="status">
          {lastRewardText}
        </div>
      )}
      {lastMonster && claimedToday && <NewMonsterNote no={lastMonster} />}
      {actionErr && (
        <p className="err" role="alert">
          {actionErr}
        </p>
      )}
      <GuestHintBanner kind="bonusDay2" show={activeDay >= 2 || streakDay >= 2} />

      <div className="daily-grid" ref={gridRef}>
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
        {!claimedToday && <span className="daily-auto-hint" id={hintId}>Подарок начислится и при закрытии</span>}
        <button
          type="button"
          className="daily-cta"
          data-autofocus
          // Главный приз случайный: после кнопки окно остаётся и показывает, какой монстр открылся.
          onClick={(e) => !repeated(e) && claimAndClose(claimedToday || activeDay !== 7)}
        >
          {claimedToday ? 'Закрыть' : 'Забрать награду'}
        </button>
        <span className="meta-timer">Следующая награда через {countdown}</span>
      </div>
    </Modal>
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
