'use client';

import { useEffect, useId, useState } from 'react';
import { CheckIcon, ChevronIcon } from '@/components/ui/icons';
import { StateArt } from '@/components/ui/StateArt';
import { formatCountdown, secondsUntilMidnight } from '@/features/daily/dailyStore';
import { useToday } from '@/features/daily/useToday';
import { brainsText } from '@/features/shop/brainsText';
import { playCoinSound } from '@/features/sound/sounds';
import { QUESTS, useQuestsStore, type Quest, type QuestId } from './questsStore';

/**
 * «Ежедневные задачи» на главной (CHE-213, docs/design/home.md). Лежит в правой панели:
 * на широком экране CSS выносит блок в поле между доской и панелью, на узком он — строка, которая раскрывается.
 */
export function DailyQuests({ onAction, disabled }: { onAction: (id: QuestId) => void; disabled: boolean }) {
  const today = useToday();
  const date = useQuestsStore((s) => s.date);
  const done = useQuestsStore((s) => s.done);
  const claimed = useQuestsStore((s) => s.claimed);
  const carried = useQuestsStore((s) => s.carried);
  const [toggled, setToggled] = useState<boolean | null>(null);
  const [got, setGot] = useState('');
  const titleId = useId();
  const listId = useId();

  useEffect(() => {
    if (today) useQuestsStore.getState().rollover();
  }, [today]);

  // До гидрации и до смены дня показываем нетронутые задачи.
  const live = today !== '' && date === today;
  const stateOf = (id: QuestId) => (!live || !done.includes(id) ? 'todo' : claimed.includes(id) ? 'claimed' : 'done');
  const ready = QUESTS.filter((q) => stateOf(q.id) === 'done').length;
  const finished = QUESTS.filter((q) => stateOf(q.id) !== 'todo').length;
  const allDone = finished === QUESTS.length;
  const left = QUESTS.reduce((sum, q) => sum + (stateOf(q.id) === 'done' ? q.reward : 0), 0);
  const open = toggled ?? ready > 0;

  const claim = (q: Quest) => {
    const n = useQuestsStore.getState().claim(q.id);
    if (n === 0) return;
    playCoinSound();
    setGot(`Начислено ${brainsText(n)}`);
    // Узкий экран: последнюю награду забрали — блок не схлопывается под пальцем.
    setToggled(open);
  };

  return (
    <section className={`quests${open ? ' open' : ''}`} aria-labelledby={titleId} data-testid="daily-quests">
      <div className="quests-box">
        <header className="quests-head">
          <img src="/assets/theme/quests/icon.webp" alt="" width={44} height={42} draggable={false} />
          <div>
            <h2 id={titleId}>Ежедневные задачи</h2>
            <p>
              Обновление через: <Countdown key={today} live={today !== ''} />
            </p>
          </div>
          <span className={`quests-count${ready > 0 ? ' ready' : ''}`}>
            <span className="visually-hidden">Выполнено </span>
            {finished}/{QUESTS.length}
          </span>
          <button
            type="button"
            className="quests-toggle"
            aria-expanded={open}
            aria-controls={listId}
            aria-label={ready > 0 ? 'Ежедневные задачи, есть награда' : 'Ежедневные задачи'}
            onClick={() => setToggled(!open)}
          >
            <ChevronIcon />
          </button>
        </header>
        {live && carried > 0 && (
          <p className="quests-carried" role="status">
            Прошлая награда уже у вас: +{brainsText(carried)}
          </p>
        )}
        {allDone && (
          <div className="quests-done">
            <StateArt name="goals" />
            <div>
              <b>{left > 0 ? 'Все задачи выполнены' : 'Всё получено'}</b>
              <p>{left > 0 ? `Осталось забрать: +${brainsText(left)}` : 'Новые задачи — после полуночи.'}</p>
            </div>
          </div>
        )}
        <ul className="quests-list" id={listId}>
          {QUESTS.map((q) => {
            const state = stateOf(q.id);
            const complete = state !== 'todo';
            return (
              <li key={q.id} className={`quest ${q.id} ${state}`} data-testid={`quest-${q.id}`}>
                {complete && (
                  <span className="quest-badge">
                    <CheckIcon size={12} />
                    Выполнено
                  </span>
                )}
                {!allDone && <img className="quest-art" src={q.image} alt="" draggable={false} />}
                <div className="quest-text">
                  <h3>{q.title}</h3>
                  <p>{q.hint}</p>
                </div>
                <div className="quest-bar" role="progressbar" aria-label={q.title} aria-valuemin={0} aria-valuemax={1} aria-valuenow={complete ? 1 : 0}>
                  <span>{complete ? '1 / 1' : '0 / 1'}</span>
                </div>
                <span className="quest-reward">
                  <img src="/assets/theme/monsters/brain-icon.png" alt="" width={24} height={24} draggable={false} />
                  <span aria-hidden>+{q.reward}</span>
                  <span className="visually-hidden">Награда: {brainsText(q.reward)}</span>
                </span>
                {/* Одна и та же кнопка во всех состояниях: фокус не теряется, когда награду забрали. */}
                <button
                  type="button"
                  className="quest-btn"
                  aria-disabled={state === 'claimed' || undefined}
                  disabled={state === 'todo' && disabled}
                  onClick={() => (state === 'todo' ? onAction(q.id) : claim(q))}
                >
                  {complete && <CheckIcon size={16} />}
                  {state === 'todo' ? q.action : state === 'done' ? 'Забрать' : 'Получено'}
                </button>
              </li>
            );
          })}
        </ul>
        <span className="visually-hidden" role="status">
          {got}
        </span>
      </div>
    </section>
  );
}

function Countdown({ live }: { live: boolean }) {
  const [left, setLeft] = useState(() => (live ? secondsUntilMidnight() : null));
  useEffect(() => {
    if (!live) return;
    const id = window.setInterval(() => setLeft(secondsUntilMidnight()), 1000);
    return () => window.clearInterval(id);
  }, [live]);
  return <span className="quests-time">{left === null ? '--:--:--' : formatCountdown(left)}</span>;
}
