'use client';

import { useEffect, useId, useState } from 'react';
import { CheckIcon, ChevronIcon } from '@/components/ui/icons';
import { StateArt } from '@/components/ui/StateArt';
import { formatCountdown, secondsUntilMidnight } from '@/features/daily/dailyStore';
import { useToday } from '@/features/daily/useToday';
import { brainsText } from '@/features/shop/brainsText';
import { isServerProgressActive, runAccountAction, useProgressSync } from '@/features/progress/progressSync';
import { playCoinSound } from '@/features/sound/sounds';
import { trackHomeEvent } from '@/features/home/experiments';
import { QUESTS, useQuestsStore, type Quest, type QuestId } from './questsStore';

/**
 * «Цели дня» на главной (CHE-213, CHE-263, docs/design/home.md). Строка, которая раскрывается.
 * `under` — стоит под кнопкой запуска (широкий экран, CHE-277): сама не открывается, чтобы не сдвигать запуск,
 * о награде говорит сумма в строке.
 * `compact` — экспериментальная компактная строка с прогрессом и суммой (CHE-278).
 */
export function DailyQuests({
  onAction,
  disabled,
  under = false,
  compact = false,
}: {
  onAction: (id: QuestId) => void;
  disabled: boolean;
  under?: boolean;
  compact?: boolean;
}) {
  const today = useToday();
  const date = useQuestsStore((s) => s.date);
  const done = useQuestsStore((s) => s.done);
  const claimed = useQuestsStore((s) => s.claimed);
  const carried = useQuestsStore((s) => s.carried);
  const [toggled, setToggled] = useState<boolean | null>(null);
  const [got, setGot] = useState('');
  const [claimErr, setClaimErr] = useState<string | null>(null);
  const busy = useProgressSync((s) => s.busy);
  const serverToday = useProgressSync((s) => s.serverToday);
  // Подписка, а не разовая проверка: сервер без прогресса возвращает аккаунт к целям браузера уже после загрузки.
  const onServer = useProgressSync(() => isServerProgressActive());
  const titleId = useId();
  const listId = useId();

  useEffect(() => {
    if (today && !onServer) useQuestsStore.getState().rollover();
  }, [today, onServer]);

  // До гидрации и до смены дня показываем нетронутые цели. Для аккаунта «сегодня» приходит с сервера.
  const effectiveToday = onServer && serverToday ? serverToday : today;
  const live = effectiveToday !== '' && date === effectiveToday;
  const stateOf = (id: QuestId) => (!live || !done.includes(id) ? 'todo' : claimed.includes(id) ? 'claimed' : 'done');
  const sum = QUESTS.reduce((n, q) => (stateOf(q.id) === 'done' ? n + q.reward : n), 0);
  const finished = QUESTS.filter((q) => stateOf(q.id) !== 'todo').length;
  const allDone = finished === QUESTS.length;
  const open = toggled ?? (sum > 0 && !under && !compact);
  // Обе цели выполнены: в свёрнутой строке «Забрать +10» важнее счётчика «2/2» (CHE-263).
  const take = !open && sum > 0 && finished === QUESTS.length;

  const claim = (q: Quest) => {
    if (isServerProgressActive()) {
      if (busy) return;
      setClaimErr(null);
      void runAccountAction({ type: 'claim_quest', quest: q.id }).then((res) => {
        if (!res) {
          setClaimErr(useProgressSync.getState().actionError ?? 'Не удалось забрать награду.');
          return;
        }
        playCoinSound();
        setGot(`Начислено ${brainsText(res.brains)}`);
        setToggled(open);
      });
      return;
    }
    const n = useQuestsStore.getState().claim(q.id);
    if (n === 0) return;
    playCoinSound();
    trackHomeEvent('quest_claim', { quest: q.id, reward: n });
    setGot(`Начислено ${brainsText(n)}`);
    // Последнюю награду забрали — блок не схлопывается под пальцем.
    setToggled(open);
  };

  return (
    <section
      className={`quests${under ? ' under' : ''}${compact ? ' compact-exp' : ''}${open ? ' open' : ''}${take ? ' take' : ''}`}
      aria-labelledby={titleId}
      data-testid="daily-quests"
      data-quests-variant={compact ? 'compact' : 'control'}
    >
      <div className="quests-box">
        <header className="quests-head">
          <img src="/assets/theme/quests/icon.webp" alt="" width={44} height={42} draggable={false} />
          <div>
            <h2 id={titleId}>Цели дня</h2>
            <p>
              <span>Обновление через:</span> <Countdown key={today} live={today !== ''} />
            </p>
          </div>
          <span className="quests-count">
            <span className="visually-hidden">Выполнено </span>
            {finished}/{QUESTS.length}
          </span>
          {/* Сумма невзятых наград. Скринридеру её называет кнопка. */}
          {sum > 0 && (
            <span className="quests-sum" aria-hidden data-testid="quests-sum">
              <img src="/assets/theme/monsters/brain-icon.png" alt="" width={18} height={18} draggable={false} />
              {take && 'Забрать\u00a0'}+{sum}
            </span>
          )}
          <button
            type="button"
            className="quests-toggle"
            aria-expanded={open}
            aria-controls={listId}
            aria-label={sum > 0 ? `Цели дня, можно забрать ${brainsText(sum)}` : 'Цели дня'}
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
        {claimErr && (
          <p className="err" role="alert" style={{ margin: '0 10px 8px' }}>
            {claimErr}
          </p>
        )}
        {allDone && (
          <div className="quests-done">
            <StateArt name="goals" />
            <div>
              <b>{sum > 0 ? 'Все цели выполнены' : 'Всё получено'}</b>
              <p>{sum > 0 ? `Осталось забрать: +${brainsText(sum)}` : 'Новые цели — после полуночи.'}</p>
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
                  className={`btn quest-btn${state === 'done' ? ' buy' : ''}`}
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
