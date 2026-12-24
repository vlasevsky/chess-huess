import type { Color, Game, Move } from '@chess/contract';

/** Контракт §4 «Часы»: 30 с на первый ход каждой стороны в партии с часами, иначе она `aborted`. */
export const FIRST_MOVE_MS = 30_000;
/** С этого остатка баннер краснеет, если ходить мне (docs/design/first-move.md). */
export const FIRST_MOVE_URGENT_MS = 10_000;

/**
 * Срок первого хода, мс серверного времени; `null` — срока нет (партия без лимита, не идёт или оба уже сходили).
 * Контракт дедлайн не отдаёт, выводим его (docs/design/first-move.md, «Откуда клиент берёт срок»):
 * полуход 0 — `updatedAt` (сервер ставит при входе; до первого хода двигает только ничья, она скрыта),
 * полуход 1 — `createdAt` первого хода.
 */
export function firstMoveDeadline(game: Pick<Game, 'status' | 'timeControl' | 'updatedAt'>, moves: readonly Pick<Move, 'createdAt'>[]): number | null {
  if (game.status !== 'active' || !game.timeControl || moves.length > 1) return null;
  const from = Date.parse(moves.length === 0 ? game.updatedAt : moves[0]!.createdAt);
  return Number.isFinite(from) ? from + FIRST_MOVE_MS : null;
}

/** Целые секунды до срока с округлением вверх, не меньше 0. */
export const secondsLeft = (deadline: number, now: number): number => Math.max(0, Math.ceil((deadline - now) / 1000));

export interface FirstMoveBanner {
  kind: 'info' | 'urgent';
  /** Ходить мне: начало текста выделено. */
  mine: boolean;
  /** Начало фразы до «Партия отменится через…». */
  lead: string;
  sec: number;
  /** Статичная фраза для скринридера (тикающее число скрыто). */
  sr: string;
}

/**
 * Баннер «30 секунд на первый ход»: кто ходит (`turn`), кто я (`me`, `null` — наблюдатель),
 * сколько осталось. `urgent` — только когда ходить мне и осталось ≤ 10 с.
 */
export function firstMoveBanner(turn: Color, me: Color | null, deadline: number, now: number): FirstMoveBanner {
  const mine = me === turn;
  const ms = deadline - now;
  const urgent = mine && ms <= FIRST_MOVE_URGENT_MS;
  const lead = mine ? 'Ваш первый ход.' : me ? 'Ждём первый ход соперника.' : `Ждём первый ход ${turn === 'w' ? 'белых' : 'чёрных'}.`;
  const who = mine ? 'Сделайте' : me ? 'Соперник должен сделать' : turn === 'w' ? 'Белые должны сделать' : 'Чёрные должны сделать';
  const base = `${who} первый ход за 30 секунд, иначе партия отменится.`;
  return {
    kind: urgent ? 'urgent' : 'info',
    mine,
    lead,
    sec: secondsLeft(deadline, now),
    sr: urgent ? `${base} Осталось 10 секунд.` : base,
  };
}
