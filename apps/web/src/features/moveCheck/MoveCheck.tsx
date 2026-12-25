'use client';

import { createGame, MOVE_BADGE, START_FEN } from '@chess/chess-core';
import type { Color, FEN } from '@chess/contract';
import { useEffect, useMemo } from 'react';
import { useBoardStore, type BoardMark } from '@/components/board/game/boardStore';
import { classIcon } from '@/components/game/moveClass';
import { LensIcon } from '@/components/ui/icons';
import { useReviewStore } from '@/features/review/reviewStore';
import { useBrainStore } from '@/features/shop/brainStore';
import { brainsText } from '@/features/shop/brainsText';
import { checkPrice, moveKey, useMoveCheck, type CheckSlot } from './moveCheckStore';

/** Ход партии: проверке нужен только UCI. */
export interface CheckableMove {
  uci: string;
}

/** Цвет стороны, сделавшей полуход `ply`, в партии с начальной позицией `initialFen`. */
export function colorOfPly(ply: number, initialFen: FEN = START_FEN): Color {
  const blackFirst = initialFen.split(' ')[1] === 'b';
  return (ply + (blackFirst ? 1 : 0)) % 2 === 0 ? 'w' : 'b';
}

/** Последний полуход стороны `side` или -1, если она ещё не ходила. */
export function lastPlyOf(side: Color, moves: readonly unknown[], initialFen: FEN = START_FEN): number {
  for (let i = moves.length - 1; i >= Math.max(0, moves.length - 2); i--) {
    if (colorOfPly(i, initialFen) === side) return i;
  }
  return -1;
}

/** Бейдж живёт до следующего хода той же стороны: дальше её ход уже не последний. */
export function badgeVisible(ply: number, plies: number): boolean {
  return ply < plies && plies <= ply + 2;
}

const BOTH: readonly Color[] = ['w', 'b'];

/**
 * Партия на экране: привязать счётчики к `gameId` (localStorage) и рисовать бейджи
 * использованных проверок над клетками, пока окно проверки открыто. Зовётся всегда,
 * в том числе после конца партии — досчитанный результат показываем.
 * `sides` — чьи бейджи видны: против ИИ и онлайн только свой цвет, на одном экране — оба.
 */
export function useMoveCheckGame(
  gameId: string | null,
  moves: readonly CheckableMove[],
  initialFen: FEN = START_FEN,
  sides: readonly Color[] = BOTH,
) {
  useEffect(() => {
    useMoveCheck.getState().bind(gameId);
  }, [gameId]);

  // Какие ходы сейчас в партии: после отмены оценка отменённого хода не должна перейти на новый.
  useEffect(() => {
    const g = createGame(initialFen);
    const line = moves.map((m) => {
      const key = moveKey(g.fen(), m.uci);
      g.move(m.uci);
      return key;
    });
    useMoveCheck.getState().setLine(line);
  }, [gameId, moves, initialFen]);

  const boundId = useMoveCheck((s) => s.gameId);
  const w = useMoveCheck((s) => s.slots.w.result);
  const b = useMoveCheck((s) => s.slots.b.result);
  const reviewOpen = useReviewStore((s) => s.open);

  useEffect(() => {
    const marks: BoardMark[] = [];
    // В Game Review доска показывает собственные бейджи разбора — не дублируем и не залипаем (CHE-82).
    if (!reviewOpen && gameId && boundId === gameId) {
      // Проверяем, не забрал ли соперник нашу фигуру на целевой клетке — не вешаем свой ?? на чужую фигуру.
      const g = createGame(initialFen);
      for (const m of moves) g.move(m.uci);
      const boardRows = g.fen().split(' ')[0]?.split('/') ?? [];
      const colorAt = (sq: string): Color | null => {
        const file = sq.charCodeAt(0) - 97;
        const rank = 8 - Number(sq[1]);
        const row = boardRows[rank];
        if (!row) return null;
        let col = 0;
        for (const ch of row) {
          const n = Number(ch);
          if (n >= 1 && n <= 8) col += n;
          else {
            if (col === file) return ch === ch.toUpperCase() ? 'w' : 'b';
            col += 1;
          }
        }
        return null;
      };
      for (const [color, r] of [['w', w], ['b', b]] as const) {
        if (!sides.includes(color) || !r || !badgeVisible(r.ply, moves.length) || colorOfPly(r.ply, initialFen) !== color) continue;
        const sq = moves[r.ply]!.uci.slice(2, 4);
        if (colorAt(sq) !== color) continue;
        const badge = MOVE_BADGE[r.cls];
        marks.push({
          key: `${gameId}-${r.ply}`,
          square: sq,
          mark: badge.mark,
          label: badge.label,
          rate: badge.rate,
          cls: r.cls,
        });
      }
    }
    useBoardStore.getState().setMarks(marks);
  }, [reviewOpen, gameId, boundId, w, b, moves, initialFen, sides]);

  useEffect(() => () => useBoardStore.getState().setMarks([]), []);
}

/** Проверка последнего хода стороны `side`: цена, состояние и запуск. Одна логика у кнопки в панели и у иконки на телефоне. */
export function useMoveCheckAction(side: Color | null, moves: readonly CheckableMove[], initialFen: FEN = START_FEN) {
  const gameId = useMoveCheck((s) => s.gameId);
  const slot: CheckSlot | null = useMoveCheck((s) => (side ? s.slots[side] : null));
  const ply = side ? lastPlyOf(side, moves, initialFen) : -1;
  const fenBefore = useMemo(() => {
    if (ply < 0) return null;
    const g = createGame(initialFen);
    for (let i = 0; i < ply; i++) g.move(moves[i]!.uci);
    return g.fen();
  }, [initialFen, moves, ply]);

  const brains = useBrainStore((s) => s.balance);
  const checkedThisPly = slot?.result?.ply === ply && ply >= 0;
  const checking = slot?.checking === true;
  const failed = !checkedThisPly && !checking && slot?.failedPly === ply && ply >= 0;
  const price = checkPrice(slot?.checks.length ?? 0);
  const canAfford = brains >= price;
  const ready = !!gameId && !!side && ply >= 0 && fenBefore !== null && !checkedThisPly && !checking;

  const onClick = () => {
    if (!ready || !side || fenBefore === null) return;
    if (!canAfford) {
      useBrainStore.getState().setShopOpen(true);
      return;
    }
    void useMoveCheck.getState().check(side, { fenBefore, uci: moves[ply]!.uci, ply });
  };

  const usedBadge = slot?.result && badgeVisible(slot.result.ply, moves.length) ? MOVE_BADGE[slot.result.cls] : null;
  return { ply, price, brains, canAfford, ready, checking, failed, checkedThisPly, usedBadge, usedCls: usedBadge ? slot!.result!.cls : null, onClick };
}

/**
 * Кнопка «Проверить ход» в панели партии (docs/design/match.md, п. 4). `side` — чью проверку
 * тратим и чей последний ход проверяем: против ИИ и онлайн — свой цвет, на одном экране —
 * цвет стороны, сделавшей последний ход (до первого хода — null).
 */
export function MoveCheckSlot({
  side,
  moves,
  initialFen = START_FEN,
  waitText = 'Станет доступна после вашего хода.',
  shared = false,
}: {
  side: Color | null;
  moves: readonly CheckableMove[];
  initialFen?: FEN;
  /** Подпись, пока проверять нечего. */
  waitText?: string;
  /** Играют вдвоём на одном экране: цена у каждой стороны своя, подпись называет сторону. */
  shared?: boolean;
}) {
  const { ply, price, brains, canAfford, ready, checking, failed, checkedThisPly, usedBadge, usedCls, onClick } = useMoveCheckAction(side, moves, initialFen);
  const note = failed
    ? 'Не удалось проверить, попробуйте ещё раз.'
    : ply < 0
      ? waitText
      : checkedThisPly
        ? `Следующая проверка${shared ? (side === 'w' ? ' белых' : ' чёрных') : ''}: ${brainsText(price)}.`
        : !canAfford
          ? `Нужно ${brainsText(price)}, у вас ${brains}. Нажмите, чтобы пополнить.`
          : null;

  return (
    <div className="review-slot">
      <button
        type="button"
        className={`review${checking ? ' busy' : ''}`}
        disabled={!ready}
        aria-busy={checking || undefined}
        aria-describedby={note ? 'review-note' : undefined}
        onClick={onClick}
      >
        <span className="lbl">
          {checking ? <span className="spin" aria-hidden /> : <LensIcon />}
          {checking ? 'Проверяем…' : 'Проверить ход'}
        </span>
        <span className="cnt review-brain-cost">
          {checkedThisPly ? (
            'Проверено'
          ) : price === 0 ? (
            'Бесплатно'
          ) : (
            <>
              <img src="/assets/theme/monsters/brain-icon.png" alt="Цена в мозгах:" width={18} height={18} draggable={false} />
              {price}
            </>
          )}
        </span>
      </button>
      {usedBadge && usedCls && (
        <p className="review-note verdict" data-testid="move-check-verdict">
          Оценка хода:
          <img src={classIcon(usedCls)} alt="" width={22} height={22} draggable={false} />
          <b>{usedBadge.label}</b>
        </p>
      )}
      {note && (
        <p className={`review-note${failed ? ' error' : ''}`} id="review-note" role={failed ? 'alert' : undefined}>
          {note}
        </p>
      )}
    </div>
  );
}
