'use client';

import type { AiLevel, Color, PlayerInfo, ReactionId } from '@chess/contract';
import { MOVE_BADGE, type Material } from '@chess/chess-core';
import { useEffect, useRef, type ReactNode } from 'react';
import { useSkinnedTheme } from '@/components/board/theme';
import { useBoardStore } from '@/components/board/game/boardStore';
import { AiAvatar, Avatar } from '@/components/profile/Avatar';
import { usePhone } from '@/components/layout/usePhone';
import { CloseIcon, FlipIcon } from '@/components/ui/icons';
import { CRITICAL_TIME_MS, formatClock, LOW_TIME_MS } from '@/features/game/clock';
import { formatSan } from '@/features/game/notation';
import { useMoveCheck } from '@/features/moveCheck/moveCheckStore';
import { useReviewStore } from '@/features/review/reviewStore';
import { useSettings } from '@/features/settings/settingsStore';
import { ClockMonster, type ClockMood } from './ClockMonster';
import { PlateMaterial } from './Material';
import { classIcon } from './moveClass';
import { EndAccuracy, type EndSummary } from './EndAccuracy';
import { PhoneEnd } from './PhoneEnd';
import { useResultView } from './resultView';

/**
 * Плашка игрока (plate-frame.webp): аватарка в гнезде слева, справа ник, метка и строка
 * взятых фигур с перевесом. Активная (чей ход) — мягкое золотое свечение.
 */
export function PlayerPlate({
  avatar,
  aiLevel,
  name,
  rating,
  tag,
  presence,
  active,
  color,
  material,
  thinking = false,
  testId,
  pos,
  emote,
  bubble,
  turnLabel = 'Ход соперника',
  mine = false,
  children,
}: {
  /** Аватарка, 'ai' — портрет уровня ИИ, null — пустое гнездо. */
  avatar: number | 'ai' | null | undefined;
  aiLevel?: AiLevel;
  name: string;
  /** Только в рейтинговой партии (docs/design/rated.md). */
  rating?: Pick<PlayerInfo, 'rating'>;
  tag?: string;
  /** Точка «в сети» у онлайн-соперника. */
  presence?: 'online' | 'idle' | 'offline';
  active: boolean;
  color: Color;
  material?: Material;
  thinking?: boolean;
  testId?: string;
  pos: 'top' | 'bottom';
  /** Онлайн: эмоция игрока сейчас видна, плашка подсвечена её цветом (CHE-254). */
  emote?: ReactionId;
  /** Облачко эмоции: справа, у края плашки. */
  bubble?: ReactNode;
  /** Телефон стоя: что читает скринридер на указателе хода (CHE-262). */
  turnLabel?: string;
  /** Моя плашка: рядом с указателем ещё и «Ваш ход», если есть место. */
  mine?: boolean;
  /** Дополнительная строка (присутствие текстом). */
  children?: ReactNode;
}) {
  const showTurn = usePhone() && active;
  const label = mine ? 'Ваш ход' : turnLabel;
  return (
    <div className={`plate ${pos}${active ? ' active' : ''}`} data-testid={testId} data-color={color} data-emote={emote}>
      {avatar === 'ai' ? (
        <AiAvatar level={aiLevel ?? 3} size={46} className="ava" />
      ) : (
        <Avatar id={avatar} size={46} className="ava" />
      )}
      <div className="info">
        <div className="name">
          {showTurn && (
            <span className="ph-turn" role="img" aria-label={label} data-testid="turn-mark">
              <svg width={10} height={14} viewBox="0 0 10 14" aria-hidden focusable="false">
                <path d="M1.5 1.5v11L9 7z" fill="currentColor" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" />
              </svg>
            </span>
          )}
          <span className="nm">{name}</span>
          {rating && (
            <span className="tag rating" data-testid="plate-rating">
              <span className="visually-hidden">рейтинг </span>
              {rating.rating}
            </span>
          )}
          {tag && <span className="tag">{tag}</span>}
          {presence && <span className={`presence ${presence}`} aria-hidden />}
        </div>
        {/* Текст рисует CSS: его уже прочитал указатель. Не помещается целиком — не виден совсем. */}
        {showTurn && mine && <span className="ph-turn-text" data-text={label} data-testid="turn-text" aria-hidden />}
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
      {bubble}
    </div>
  );
}

/**
 * Часы игрока рядом с плашкой: монстрик-будильник и время. Стоят — белые, он спит; идут — жёлтые;
 * < 30 с — красные, испуган; < 10 с на своём ходу — сплошной красный; 0 — глаза крестиками.
 */
export function Clock({ ms, running, active = running, label }: { ms: number; running: boolean; active?: boolean; label: string }) {
  const low = ms < LOW_TIME_MS;
  // Пульс — у того, чей ход, даже если часы ещё не пошли (UX/UI §3.3).
  const pulse = low && active;
  const cls = ['clock', 'play-clock', running && !low ? 'run' : '', low ? 'low' : '', pulse ? 'pulse' : '', pulse && ms < CRITICAL_TIME_MS ? 'crit' : '']
    .filter(Boolean)
    .join(' ');
  const mood: ClockMood = ms <= 0 ? 'out' : low ? 'scared' : running ? 'awake' : 'asleep';
  return (
    <div className={cls} role="timer" aria-label={label}>
      <ClockMonster mood={mood} />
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
  const pieces = useSkinnedTheme().pieces;
  const hint = useBoardStore((s) => s.hint);
  return (
    <div className="status play-status" aria-live="polite">
      <span className="turn-orb" aria-hidden>
        {turn && <img src={pieces.src(turn, 'k')} alt="" />}
      </span>
      <p className="s1">{title}</p>
      {/* Почему хода не будет (CHE-282) — на месте подписи, строка та же: панель не сдвигается. */}
      {hint ? (
        <p key={hint.id} className="s2 move-hint" data-testid="move-hint">
          {hint.text}
        </p>
      ) : (
        detail && <p className={`s2${alert ? ' alert' : ''}`}>{detail}</p>
      )}
    </div>
  );
}

/** Шах стороне, чей ход: подпись «Шах! Защитите короля.» вместо режима (docs/design/match.md). */
export function useCheckedSide(): Color | null {
  const checked = useBoardStore((s) => s.checked);
  const mated = useBoardStore((s) => s.mated);
  return mated ? null : checked;
}

/** История ходов: пары по строкам, номер приглушён, текущий ход — золотая плашка, прокрутка к концу. */
export function MoveList({
  sans,
  activePly,
  onSelectPly,
}: {
  sans: readonly string[];
  /** 1-based полуход для подсветки (по умолчанию — последний). */
  activePly?: number | null;
  /** Клик по ходу для просмотра истории (CHE-109). */
  onSelectPly?: (ply: number) => void;
}) {
  const ref = useRef<HTMLOListElement>(null);
  const notation = useSettings((s) => s.notation);
  const wCheck = useMoveCheck((s) => (s.gameId ? s.slots.w.result : null));
  const bCheck = useMoveCheck((s) => (s.gameId ? s.slots.b.result : null));
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (activePly == null) el.scrollTop = el.scrollHeight;
    // На телефоне ходы идут одной строкой (responsive.css): последний или выбранный ход держим на виду.
    const cur = el.querySelector<HTMLElement>('.cur');
    if (cur) el.scrollLeft += cur.getBoundingClientRect().right - el.getBoundingClientRect().right + el.clientWidth / 3;
  }, [sans.length, activePly]);
  const rows: [string, string | undefined][] = [];
  for (let i = 0; i < sans.length; i += 2) rows.push([sans[i]!, sans[i + 1]]);
  const curPly = activePly === undefined || activePly === null ? sans.length : activePly;
  const cell = (san: string | undefined, ply: number) => {
    const cls = `m${curPly === ply ? ' cur' : ''}`;
    if (!san) return <span className={cls} />;
    const text = formatSan(san, notation);
    const zeroPly = ply - 1;
    const checked = wCheck?.ply === zeroPly ? wCheck : bCheck?.ply === zeroPly ? bCheck : null;
    const badge = checked ? MOVE_BADGE[checked.cls] : null;
    const content = (
      <>
        <span>{text}</span>
        {badge && checked && (
          <span
            className="rmark rmark-img move-badge"
            data-rate={badge.rate}
            data-class={checked.cls}
            title={badge.label}
            data-testid={`move-badge-${ply}`}
          >
            <img src={classIcon(checked.cls)} alt="" draggable={false} />
            <span className="visually-hidden">{badge.label}</span>
          </span>
        )}
      </>
    );
    if (!onSelectPly) return <span className={cls}>{content}</span>;
    return (
      <button type="button" className={`${cls} m-btn`} onClick={() => onSelectPly(ply)}>
        {content}
      </button>
    );
  };
  return (
    <ol className="moves play-moves" ref={ref} aria-label="История ходов">
      {rows.map(([w, b], i) => (
        <li key={i}>
          <span className="n" aria-hidden>
            {i + 1}.
          </span>
          {cell(w, 2 * i + 1)}
          {cell(b, 2 * i + 2)}
        </li>
      ))}
      {rows.length === 0 && <li className="empty">Ходов пока нет</li>}
    </ol>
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
  rating,
  summary,
  rematch,
  children,
}: {
  title: string;
  ribbon: boolean;
  detail?: string;
  meta?: string;
  /** Новый рейтинг и изменение после рейтинговой партии. */
  rating?: ReactNode;
  /** Игроки и результат для точности. Нет — партия отменена: на телефоне итог открывается сразу, аватаров нет. */
  summary?: EndSummary;
  /** Телефон: «Реванш» рядом с доской, до экрана итога (CHE-287). На широком экране он и так в карточке. */
  rematch?: ReactNode;
  children: ReactNode;
}) {
  const phone = usePhone();
  if (phone) {
    return (
      <PhoneEnd title={title} detail={detail} meta={meta} rating={rating} summary={summary} rematch={rematch}>
        {children}
      </PhoneEnd>
    );
  }
  return (
    <ResultPanel title={title} ribbon={ribbon} detail={detail} meta={meta} rating={rating} summary={summary}>
      {children}
    </ResultPanel>
  );
}

function ResultPanel({
  title,
  ribbon,
  detail,
  meta,
  rating,
  summary,
  children,
}: {
  title: string;
  ribbon: boolean;
  detail?: string;
  meta?: string;
  rating?: ReactNode;
  summary?: EndSummary;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const canReview = useReviewStore((s) => s.game !== null);
  // Разбор появляется сразу вслед за карточкой: фокус переходит на «Разобрать партию», а не остаётся на «Реванше».
  useEffect(() => {
    const card = ref.current;
    (card?.querySelector<HTMLElement>('.btn.primary') ?? card?.querySelector<HTMLElement>('.btn'))?.focus({ preventScroll: true });
  }, [canReview]);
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
        <div className="result-head win">
          <h2>{title}</h2>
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
      {rating}
      {summary && <EndAccuracy {...summary} />}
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
  return [movesText(plies), control].filter(Boolean).join(' · ');
}

function movesText(plies: number): string {
  const n = Math.ceil(plies / 2);
  const mod10 = n % 10;
  const mod100 = n % 100;
  const word = mod10 === 1 && mod100 !== 11 ? 'ход' : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) ? 'хода' : 'ходов';
  return `${n} ${word}`;
}
