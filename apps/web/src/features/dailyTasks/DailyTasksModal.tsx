'use client';

import Link from 'next/link';
import { ArtHead, Modal } from '@/components/ui/Modal';
import { ModalRibbon } from '@/components/ui/ModalRibbon';
import { hasSecretMonster, useAlbumStore } from '@/features/album/albumStore';
import { useToday } from '@/features/daily/useToday';
import { isServerProgressActive, runAccountAction } from '@/features/progress/progressSync';
import { TASK_DIFFICULTIES, type TaskDifficulty } from './puzzlesDb';
import { useDailyTasksStore } from './dailyTasksStore';

/** Модалка «Задача дня»: выбор одной сложности в сутки (Лёгкая / Средняя / Сложная). */
export function DailyTasksModal() {
  const open = useDailyTasksStore((s) => s.modalOpen);
  const setOpen = useDailyTasksStore((s) => s.setModalOpen);
  const chooseDifficulty = useDailyTasksStore((s) => s.chooseDifficulty);
  const getTodayState = useDailyTasksStore((s) => s.getTodayState);
  // Подписка на поля и дату, чтобы перерисоваться при смене состояния и в 00:00
  useToday();
  useDailyTasksStore((s) => s.chosenDifficulty);
  useDailyTasksStore((s) => s.solved);

  const monsterLeft = useAlbumStore((s) => hasSecretMonster(s.owned));

  if (!open) return null;

  const { chosenDifficulty, solved } = getTodayState();

  const onStart = (diff: TaskDifficulty) => {
    const ok = chooseDifficulty(diff);
    if (!ok) return;
    if (isServerProgressActive()) void runAccountAction({ type: 'choose_puzzle', difficulty: diff });
    setOpen(false);
  };

  return (
    <Modal className="modal meta-modal tasks-modal" testId="daily-tasks-modal" onClose={() => setOpen(false)}>
      <ArtHead title="Задача дня">
        <ModalRibbon title="Задача дня" sub="Выберите сложность и начните!" />
      </ArtHead>

      <div className="modal-scroll">
        {(solved || chosenDifficulty) && (
          <p className="meta-sub">
            {solved ? 'ЗАДАЧА ДНЯ УЖЕ РЕШЕНА! НОВАЯ ПОЯВИТСЯ В 00:00.' : 'ВЫ ВЫБРАЛИ ЗАДАЧУ НА СЕГОДНЯ — ПРОДОЛЖАЙТЕ И ЗАБИРАЙТЕ МОЗГИ!'}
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
                  <button type="button" className="btn task-cta" disabled>
                    Недоступно
                  </button>
                ) : (
                  <Link
                    href="/tasks"
                    className={`btn task-cta${isChosen || (!chosenDifficulty && d.recommended) ? ' primary' : ''}`}
                    onClick={() => onStart(d.id)}
                  >
                    {isChosen && solved ? '✓ Решено' : isChosen ? 'Продолжить' : 'Начать'}
                  </Link>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}
