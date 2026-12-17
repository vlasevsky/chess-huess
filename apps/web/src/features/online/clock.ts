import { timeControlLabel, type Color, type Game, type ISODate, type TimeControl } from '@chess/contract';

/**
 * Сдвиг часов клиента от сервера (контракт §4, «Часы»): `offset = serverNow − Date.now()`
 * по последнему ответу REST (`X-Server-Now`) или событию сокета (`serverNow`).
 */
let offset = 0;

export function noteServerNow(serverNow: ISODate | null | undefined, localNow = Date.now()): void {
  if (!serverNow) return;
  const t = Date.parse(serverNow);
  if (Number.isFinite(t)) offset = t - localNow;
}

/** Текущее серверное время, мс. */
export const serverNow = (localNow = Date.now()): number => localNow + offset;

/** Только для тестов. */
export function __resetServerOffset() {
  offset = 0;
}

type ClockState = Pick<Game, 'clock' | 'clockRunningSince' | 'currentFen'>;

/** Чей ход по FEN. */
export const fenTurn = (fen: string): Color => (fen.split(' ')[1] === 'b' ? 'b' : 'w');

/**
 * Остаток стороны `side` в мс на серверный момент `now`; `null` — партия без часов.
 * Идут часы стороны, чей ход по `currentFen`, и только если `clockRunningSince !== null`.
 */
export function onlineRemaining(game: ClockState, side: Color, now: number): number | null {
  if (!game.clock) return null;
  const left = game.clock[side];
  if (!game.clockRunningSince || fenTurn(game.currentFen) !== side) return left;
  return Math.max(0, left - Math.max(0, now - Date.parse(game.clockRunningSince)));
}

/** `5+0` или «без лимита» — для карточек приглашения и ожидания. */
export const timeControlText = (tc: TimeControl | null): string => (tc ? timeControlLabel(tc) : 'без лимита');
