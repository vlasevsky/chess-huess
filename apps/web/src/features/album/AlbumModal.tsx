'use client';

import { useEffect, useId, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { createPortal } from 'react-dom';
import { trapFocus } from '@/components/ui/focusTrap';
import { CloseIcon } from '@/components/ui/icons';
import { LockIcon } from '@/components/ui/LockIcon';
import { useProfile } from '@/features/profile/profileStore';
import { ALBUM_REWARDS, nextReward, useAlbumRewards } from './albumRewards';
import { ALBUM, foundCount, hasSecretMonster, monsterImage, silhouetteImage, useAlbumStore, type AlbumMonster } from './albumStore';
import { openGoal } from './goalNav';
import { isAlbumPlay, monsterGoal } from './goals';

/**
 * Модалка «Альбом коллекции монстров» (CHE-171): ближайшая награда и 20 карточек (CHE-296).
 * Состояние карточки написано словами: «Открыт», «Ваш аватар», условие открытия или «Секретный».
 * `playing` — на экране идёт партия (альбом открыли из магазина): уйти из неё кнопкой «Сыграть» нельзя (CHE-297).
 */
export function AlbumModal({ playing = false }: { playing?: boolean }) {
  const open = useAlbumStore((s) => s.open);
  const owned = useAlbumStore((s) => s.owned);
  const setOpen = useAlbumStore((s) => s.setOpen);
  const card = useAlbumStore((s) => s.card);
  const claimed = useAlbumRewards((s) => s.claimed);
  const avatar = useProfile((s) => s.avatar);
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const back = document.activeElement as HTMLElement | null;
    const target = card && dialogRef.current?.querySelector<HTMLElement>(`[data-testid="album-${card}"]`);
    if (target) {
      (target.querySelector('button') ?? target).focus({ preventScroll: true });
      target.scrollIntoView?.({ block: 'center' });
    } else dialogRef.current?.focus();
    return () => back?.focus?.();
  }, [open, card]);

  if (!open) return null;

  const total = ALBUM.length;
  const count = foundCount(owned);
  const next = nextReward(count);
  const percent = Math.round((count / total) * 100);
  const summary = `Собрано: ${count} / ${total} • ${count === total ? 'Полная коллекция' : `Осталось найти: ${total - count}`}`;

  return createPortal(
    <div className="scrim modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="modal meta-modal album-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="album-modal"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            setOpen(false);
          }
          if (e.key === 'Tab') trapFocus(e, dialogRef.current);
        }}
      >
        <div className="album-rings" aria-hidden />
        <Sparkles />
        <h2 className="visually-hidden" id={titleId}>
          Альбом коллекции монстров
        </h2>
        <div className="album-head">
          <img src="/assets/theme/album/header-v2.webp" alt="" draggable={false} />
          {/* Дуга идёт вдоль нижней ленты header-v2.webp: у ленты другой изгиб — другая и дуга. */}
          <svg viewBox="0 0 1175 318" role="img" aria-label={summary}>
            <path id="album-arc" d="M215,270 Q587,219 959,270" fill="none" />
            <text textAnchor="middle" aria-hidden>
              <textPath href="#album-arc" startOffset="50%">
                {summary.toUpperCase()}
              </textPath>
            </text>
          </svg>
        </div>
        <button type="button" className="meta-close" aria-label="Закрыть" onClick={() => setOpen(false)}>
          <CloseIcon />
        </button>

        <div className="album-goal">
          <b>
            <span>ПРОГРЕСС: </span>
            {percent}%
          </b>
          <div className="album-track">
            <div
              className="album-progress"
              role="progressbar"
              aria-label="Прогресс коллекции"
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <i style={{ width: `${percent}%` }} />
            </div>
            {ALBUM_REWARDS.map((r) => {
              const got = claimed.includes(r.count);
              const tip = `${r.count} монстров — ${r.tip}${got ? ', получено' : ''}`;
              return (
                <button
                  key={r.count}
                  type="button"
                  className={`album-mark${got ? ' got' : r === next?.reward ? ' next' : ''}`}
                  style={{ left: `${(r.count / total) * 100}%` }}
                  aria-label={tip}
                  data-testid={`album-reward-${r.count}`}
                >
                  <img src={r.icon} alt="" draggable={false} />
                  <em aria-hidden>
                    {got ? <i>✓</i> : <MonsterHead />}
                    {r.count}
                  </em>
                  <b aria-hidden>{r.label}</b>
                  <span aria-hidden>{tip}</span>
                </button>
              );
            })}
          </div>
        </div>

        <p className="album-next" data-testid="album-next">
          {next ? (
            <>
              До награды {next.left}: <b>{next.reward.tip}</b>
            </>
          ) : (
            <b>Все награды альбома получены</b>
          )}
        </p>

        <ul className="album-grid">
          {ALBUM.map((m) => (
            <Card key={m.no} monster={m} has={owned.includes(m.no)} worn={m.no === avatar} play={isAlbumPlay() && !playing} back={m.no === card} />
          ))}
        </ul>
        {hasSecretMonster(owned) && (
          <p className="album-hint">Секретные монстры прячутся в подарке дня, сложных задачах и магазине мозгов</p>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** Карточка: рисунок, имя и одна строка состояния. У секретного ни имя, ни редкость не попадают в разметку. */
function Card({ monster: m, has, worn, play, back }: { monster: AlbumMonster; has: boolean; worn: boolean; play: boolean; back: boolean }) {
  return (
    <li
      className={`album-card${has ? '' : ' locked'}${has && worn ? ' worn' : ''}${back ? ' came' : ''}`}
      data-testid={`album-${m.no}`}
      tabIndex={back ? -1 : undefined}
    >
      <span className="album-pic">
        <img src={cardImage(m, has)} alt={has ? '' : 'Ещё не найден'} draggable={false} />
        {!has && (
          <em>
            <LockIcon />#{String(m.no).padStart(2, '0')}
          </em>
        )}
      </span>
      <b>{has || m.how ? m.name : '???'}</b>
      {has ? (
        <>
          <span className="album-stars" role="img" aria-label={`Редкость: ${m.stars} из 3`}>
            {'★'.repeat(m.stars)}
          </span>
          <span className="album-state">{worn ? 'Ваш аватар' : '✓ Открыт'}</span>
        </>
      ) : (
        <span className="album-how">{m.how ?? 'Секретный'}</span>
      )}
      {play && !has && monsterGoal(m.no) && <PlayButton monster={m} />}
    </li>
  );
}

/** Ведёт на экран цели с готовыми настройками; партию игрок начинает там сам (CHE-297). */
function PlayButton({ monster: m }: { monster: AlbumMonster }) {
  const router = useRouter();
  return (
    <button type="button" className="btn album-play" aria-label={`Сыграть: ${m.name}. ${m.how}`} onClick={() => openGoal(m.no, router.push)}>
      Сыграть
    </button>
  );
}

const cardImage = (m: AlbumMonster, has: boolean): string =>
  has ? monsterImage(m.no) : m.how ? '/assets/theme/album/locked.webp' : silhouetteImage(m.no);

/** Голова монстра рядом с порогом: «10 монстров» без слов. */
function MonsterHead() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden>
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M1.5,1 Q1.6,4 3.6,5.2 Q2,7 2,9.5 Q2,15 8,15 Q14,15 14,9.5 Q14,7 12.4,5.2 Q14.4,4 14.5,1 Q12.6,3.2 10.4,3.6 Q8,2.8 5.6,3.6 Q3.4,3.2 1.5,1 z M5.7,7.4 a1.5,1.5 0 1 0 0.01,0 z M10.3,7.4 a1.5,1.5 0 1 0 0.01,0 z"
      />
    </svg>
  );
}

/** Звёздочки и конфетти по полям страницы, как на макете. */
function Sparkles() {
  const star = (x: number, y: number, r: number) =>
    `M${x},${y - r} Q${x},${y} ${x + r},${y} Q${x},${y} ${x},${y + r} Q${x},${y} ${x - r},${y} Q${x},${y} ${x},${y - r} z`;
  return (
    <svg className="album-sparkles" viewBox="0 0 1000 750" preserveAspectRatio="none" aria-hidden>
      <path fill="#F6C667" d={[star(80, 110, 12), star(935, 90, 11), star(38, 665, 12), star(862, 45, 8)].join(' ')} />
      <path fill="#A9A3DB" d={`${star(895, 118, 13)} ${star(75, 700, 9)} M62,40 l9,4 l6,14 l-9,-4 z`} />
      <path fill="#F2A0B5" d={`${star(868, 88, 7)} M880,40 l7,-6 l4,10 l-7,6 z M40,100 l10,3 l-3,6 l-9,-3 z`} />
      <path fill="#8FCFC0" d={`${star(945, 690, 13)} M36,150 l14,-5 l3,5 l-13,6 z`} />
    </svg>
  );
}
