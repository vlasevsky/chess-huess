'use client';

import Link from 'next/link';
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { trapFocus } from '@/components/ui/focusTrap';
import { useAlbumStore } from '@/features/album/albumStore';
import { hasBonusMonster } from '@/features/daily/dailyStore';
import { useToday } from '@/features/daily/useToday';
import { TASK_DIFFICULTIES, type TaskDifficulty } from './puzzlesDb';
import { useDailyTasksStore } from './dailyTasksStore';

/** Модалка «Ежедневная задача»: выбор одной сложности в сутки (Лёгкая / Средняя / Сложная). */
export function DailyTasksModal() {
  const open = useDailyTasksStore((s) => s.modalOpen);
  const setOpen = useDailyTasksStore((s) => s.setModalOpen);
  const chooseDifficulty = useDailyTasksStore((s) => s.chooseDifficulty);
  const getTodayState = useDailyTasksStore((s) => s.getTodayState);
  // Подписка на поля и дату, чтобы перерисоваться при смене состояния и в 00:00
  useToday();
  useDailyTasksStore((s) => s.chosenDifficulty);
  useDailyTasksStore((s) => s.solved);

  const monsterLeft = useAlbumStore((s) => hasBonusMonster(s.owned));

  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const back = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    return () => back?.focus?.();
  }, [open]);

  if (!open) return null;

  const { chosenDifficulty, solved } = getTodayState();

  const onStart = (diff: TaskDifficulty) => {
    const ok = chooseDifficulty(diff);
    if (!ok) return;
    setOpen(false);
  };

  return createPortal(
    <div className="scrim modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="modal meta-modal tasks-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="daily-tasks-modal"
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
          src="/assets/theme/monsters/header-tasks.png"
          alt="Ежедневная задача"
          draggable={false}
        />
        <h2 className="visually-hidden" id={titleId}>
          Ежедневная задача
        </h2>
        <button type="button" className="meta-close" aria-label="Закрыть" onClick={() => setOpen(false)}>
          ✕
        </button>

        {(solved || chosenDifficulty) && (
          <p className="meta-sub">
            {solved
              ? 'ЗАДАЧА ДНЯ УЖЕ РЕШЕНА! ЗАХОДИ ЗАВТРА В 00:00.'
              : 'ТЫ ВЫБРАЛ ЗАДАЧУ НА СЕГОДНЯ — ПРОДОЛЖАЙ И ЗАБИРАЙ МОЗГИ!'}
          </p>
        )}

        <div className="tasks-grid">
          {TASK_DIFFICULTIES.map((d) => {
            const locked = chosenDifficulty !== null && chosenDifficulty !== d.id;
            const isChosen = chosenDifficulty === d.id;
            return (
              <div
                key={d.id}
                className={`task-card task-${d.id}${d.recommended ? ' recommended' : ''}${locked ? ' locked' : ''}${isChosen && solved ? ' solved' : ''}`}
                data-testid={`task-card-${d.id}`}
              >
                {d.recommended && <span className="task-rec">РЕКОМЕНДУЕМО</span>}
                <div className={`task-pill task-pill-${d.id}`}>{d.label}</div>
                <div className="task-stars" aria-label={`Сложность ${d.stars} из 3`}>
                  {[1, 2, 3].map((n) => (
                    <span key={n} className={n <= d.stars ? 'star on' : 'star'}>
                      ★
                    </span>
                  ))}
                </div>
                <img className="task-avatar" src={d.avatar} alt="" width={120} height={99} draggable={false} />
                <p className="task-desc">{d.subtitle}</p>
                <div className="task-reward">
                  <img src={d.rewardImg} alt="" width={46} height={46} draggable={false} />
                  <b>
                    +{d.reward} МОЗГОВ{d.id === 'hard' && monsterLeft && ' + МОНСТР'}
                  </b>
                </div>
                {locked ? (
                  <button type="button" className={`task-cta task-cta-${d.id}`} disabled>
                    НЕДОСТУПНО
                  </button>
                ) : (
                  <Link
                    href="/tasks"
                    className={`task-cta task-cta-${d.id}`}
                    style={{ display: 'grid', placeItems: 'center', textDecoration: 'none' }}
                    onClick={() => onStart(d.id)}
                  >
                    {isChosen && solved ? '✓ РЕШЕНО' : isChosen ? 'ПРОДОЛЖИТЬ' : 'НАЧАТЬ'}
                  </Link>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>,
    document.body,
  );
}
