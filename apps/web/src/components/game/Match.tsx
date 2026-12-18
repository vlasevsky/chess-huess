'use client';

import type { AvatarId, Color } from '@chess/contract';
import type { Material } from '@chess/chess-core';
import { useEffect, useRef, type ReactNode } from 'react';
import { useBoardTheme } from '@/components/board/theme';
import { useBoardStore } from '@/components/board/game/boardStore';
import { Avatar } from '@/components/profile/Avatar';
import { CloseIcon, FlipIcon, LensIcon, OrbIcon } from '@/components/ui/icons';
import { formatClock, LOW_TIME_MS } from '@/features/local/clock';
import { PlateMaterial } from './Material';
import { useResultView } from './resultView';

/**
 * Плашка игрока (plate-frame.webp): аватарка в гнезде слева, справа ник, метка и строка
 * взятых фигур с перевесом. Активная (чей ход) — мягкое золотое свечение.
 */
export function PlayerPlate({
  avatar,
  name,
  tag,
  presence,
  active,
  color,
  material,
  thinking = false,
  testId,
  pos,
  children,
}: {
  /** Аватарка, 'ai' — медальон с хрустальным шаром, null — пустое гнездо. */
  avatar: AvatarId | 'ai' | null | undefined;
  name: string;
  tag?: string;
  /** Точка «в сети» у онлайн-соперника. */
  presence?: 'online' | 'idle' | 'offline';
  active: boolean;
  color: Color;
  material?: Material;
  thinking?: boolean;
  testId?: string;
  pos: 'top' | 'bottom';
  /** Дополнительная строка (присутствие текстом, рейтинг). */
  children?: ReactNode;
}) {
  return (
    <div className={`plate ${pos}${active ? ' active' : ''}`} data-testid={testId} data-color={color}>
      {avatar === 'ai' ? (
        <span className="ai-socket" aria-hidden>
          <OrbIcon />
        </span>
      ) : (
        <Avatar id={avatar} size={64} className="ava" />
      )}
      <div className="info">
        <div className="name">
          <span className="nm">{name}</span>
          {tag && <span className="tag">{tag}</span>}
          {presence && <span className={`presence ${presence}`} aria-hidden />}
        </div>
        <div className="meta">
          {material && <PlateMaterial color={color} material={material} />}
          {children}
          {thinking && (
            <span className="play-thinking">
              думает
              <span className="thinking" aria-hidden>
                <i />
                <i />
                <i />
              </span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

/** Часы-капсула у правого края доски. Идут — светлое золото; < 30 с — красные с песочными часами. */
export function Clock({ ms, running, active = running, label }: { ms: number; running: boolean; active?: boolean; label: string }) {
  const low = ms < LOW_TIME_MS;
  // Пульс — у того, чей ход, даже если часы ещё не пошли (UX/UI §3.3).
  const cls = ['clock', 'play-clock', running && !low ? 'run' : '', low ? 'low' : '', low && active ? 'pulse' : '']
    .filter(Boolean)
    .join(' ');
  return (
    <div className={cls} role="timer" aria-label={label}>
      {low && <span className="ico" aria-hidden />}
      {formatClock(ms)}
    </div>
  );
}

/**
 * Статус партии вверху панели: медальон с королём того, чей ход, главная строка и подпись
 * (режим и контроль). `alert` — подпись красным (шах).
 */
export function MatchStatus({
  turn,
  title,
  detail,
  alert = false,
}: {
  turn: Color | null;
  title: ReactNode;
  detail?: ReactNode;
  alert?: boolean;
}) {
  const pieces = useBoardTheme((s) => s.theme.pieces);
  return (
    <div className="status play-status" aria-live="polite">
      <span className="turn-orb" aria-hidden>
        {turn && <img src={pieces.src(turn, 'k')} alt="" />}
      </span>
      <p className="s1">{title}</p>
      {detail && <p className={`s2${alert ? ' alert' : ''}`}>{detail}</p>}
    </div>
  );
}

/** Шах стороне, чей ход: подпись «Шах! Защитите короля.» вместо режима (docs/design/match.md). */
export function useCheckedSide(): Color | null {
  const checked = useBoardStore((s) => s.checked);
  const mated = useBoardStore((s) => s.mated);
  return mated ? null : checked;
}

/** История ходов: пары по строкам, номер приглушён, последний ход — золотая плашка, прокрутка к концу. */
export function MoveList({ sans }: { sans: readonly string[] }) {
  const ref = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [sans.length]);
  const rows: [string, string | undefined][] = [];
  for (let i = 0; i < sans.length; i += 2) rows.push([sans[i]!, sans[i + 1]]);
  const last = sans.length - 1;
  return (
    <ol className="moves play-moves" ref={ref} aria-label="История ходов">
      {rows.map(([w, b], i) => (
        <li key={i}>
          <span className="n" aria-hidden>
            {i + 1}.
          </span>
          <span className={`m${last === 2 * i ? ' cur' : ''}`}>{w}</span>
          <span className={`m${last === 2 * i + 1 ? ' cur' : ''}`}>{b ?? ''}</span>
        </li>
      ))}
      {rows.length === 0 && <li className="empty">Ходов пока нет</li>}
    </ol>
  );
}

/**
 * Слот «Проверить ход» (M3): кнопка видна, но выключена до майлстоуна M3 —
 * место в панели зарезервировано, раскладка не прыгнет, когда функция появится.
 */
export function ReviewSlot() {
  return (
    <div className="review-slot">
      <button type="button" className="review" disabled aria-describedby="review-note">
        <span className="lbl">
          <LensIcon />
          Проверить ход
        </span>
        <span className="cnt">скоро</span>
      </button>
      <p className="review-note" id="review-note">
        Оценка вашего хода появится в одном из следующих обновлений.
      </p>
    </div>
  );
}

/** ⇅ «Перевернуть доску»: только вид, ориентацию режима не меняет. */
export function FlipBoardButton() {
  return (
    <button
      type="button"
      className="btn icon"
      aria-label="Перевернуть доску"
      title="Перевернуть доску"
      onClick={() => {
        const s = useBoardStore.getState();
        s.setOrientation(s.orientation === 'w' ? 'b' : 'w');
      }}
    >
      <FlipIcon />
    </button>
  );
}

/**
 * Карточка итога поверх доски: лента banner.webp с заголовком в картуше (победа, ничья),
 * у поражения — без ленты. Фокус — на главную кнопку. Красный крестик и Esc сворачивают
 * карточку (CHE-71), вернуть её — `ShowResultButton` в панели.
 */
export function ResultCard({
  title,
  ribbon,
  detail,
  meta,
  children,
}: {
  title: string;
  ribbon: boolean;
  detail?: string;
  meta?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('.btn')?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Esc поверх другой модалки (профиль) закрывает только её.
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      useResultView.getState().close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div ref={ref} className={`result${ribbon ? '' : ' plain'}`} role="dialog" aria-label="Итог партии">
      <button
        type="button"
        className="result-x"
        aria-label="Закрыть итог"
        title="Закрыть (Esc)"
        onClick={() => useResultView.getState().close()}
      >
        <CloseIcon size={24} />
      </button>
      {ribbon ? (
        <div className="ribbon">
          <img src="/assets/theme/master-hall/banner.webp" alt="" />
          <h2 className={title.length > 9 ? 'long' : undefined}>{title}</h2>
        </div>
      ) : (
        <h2 className="result-title">{title}</h2>
      )}
      {(detail || meta) && (
        <p className="why">
          {detail}
          {meta && <small>{meta}</small>}
        </p>
      )}
      <div className="acts">{children}</div>
    </div>
  );
}

/**
 * «Итог партии» в подвале панели, пока карточка свёрнута. Появляется только после крестика
 * или Esc, поэтому сразу забирает фокус: клавиатура не теряется.
 */
export function ShowResultButton() {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  return (
    <button ref={ref} type="button" className="btn gold" onClick={() => useResultView.getState().reopen()}>
      Итог партии
    </button>
  );
}

/** «16 ходов · 5+0»: ходы — полные (по ходу белых). */
export function movesMeta(plies: number, control?: string | null): string {
  const n = Math.ceil(plies / 2);
  const mod10 = n % 10;
  const mod100 = n % 100;
  const word = mod10 === 1 && mod100 !== 11 ? 'ход' : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) ? 'хода' : 'ходов';
  return [`${n} ${word}`, control].filter(Boolean).join(' · ');
}
