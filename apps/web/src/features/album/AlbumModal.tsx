'use client';

import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { trapFocus } from '@/components/ui/focusTrap';
import { ALBUM_REWARDS, useAlbumRewards } from './albumRewards';
import { ALBUM, monsterImage, silhouetteImage, useAlbumStore, type AlbumMonster } from './albumStore';

/** Модалка «Альбом коллекции монстров» (CHE-171): 20 карточек, у закрытых открытых написано условие, секретные — силуэт и «???» (CHE-204). */
export function AlbumModal() {
  const open = useAlbumStore((s) => s.open);
  const owned = useAlbumStore((s) => s.owned);
  const setOpen = useAlbumStore((s) => s.setOpen);
  const claimed = useAlbumRewards((s) => s.claimed);
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const back = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    return () => back?.focus?.();
  }, [open]);

  if (!open) return null;

  const total = ALBUM.length;
  const count = ALBUM.filter((m) => owned.includes(m.no)).length;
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
          ✕
        </button>

        <div className="album-goal">
          <b>ПРОГРЕСС: {percent}%</b>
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
              const tip = `${r.count} монстров — ${r.tip}`;
              return (
                <button
                  key={r.count}
                  type="button"
                  className={`album-mark${got ? ' got' : ''}`}
                  style={{ left: `${(r.count / total) * 100}%` }}
                  aria-label={got ? `${tip}, получено` : tip}
                  data-testid={`album-reward-${r.count}`}
                >
                  <img src={r.brains ? '/assets/theme/monsters/brain-icon.png' : r.image} alt="" draggable={false} />
                  {got && <i aria-hidden>✓</i>}
                  <span aria-hidden>{tip}</span>
                </button>
              );
            })}
          </div>
        </div>

        <ul className="album-grid">
          {ALBUM.map((m) => {
            const has = owned.includes(m.no);
            const secret = !has && !m.how;
            return (
              <li key={m.no} className={`album-card${has ? '' : ' locked'}`} data-testid={`album-${m.no}`}>
                <span className="album-pic">
                  <img src={cardImage(m, has)} alt={has ? '' : 'Ещё не найден'} draggable={false} />
                  {!has && <em>#{String(m.no).padStart(2, '0')}</em>}
                </span>
                {secret ? <b aria-label="Секретный монстр">???</b> : <b>{m.name}</b>}
                <span className="album-stars" role="img" aria-label={`Редкость: ${m.stars} из 3`}>
                  {'★'.repeat(m.stars)}
                </span>
                {!has && m.how && <span className="album-how">{m.how}</span>}
              </li>
            );
          })}
        </ul>
        <p className="album-hint">Секретные монстры прячутся в ежедневном бонусе и сложных задачах</p>
      </div>
    </div>,
    document.body,
  );
}

const cardImage = (m: AlbumMonster, has: boolean): string =>
  has ? monsterImage(m.no) : m.how ? '/assets/theme/album/locked.webp' : silhouetteImage(m.no);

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
