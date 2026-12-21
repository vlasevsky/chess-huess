import type { Game } from '@chess/contract';
import { describe, expect, it } from 'vitest';
import { resultText } from './texts';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
const player = (id: string) => ({ id, username: `guest_${id}`, displayName: id, avatar: 1 as const, rating: 1200, isGuest: true });

function aborted(over: Partial<Game> = {}): Game {
  return {
    id: 'g1', mode: 'online', status: 'aborted', whiteId: 'w1', blackId: 'b1', white: player('w1'), black: player('b1'),
    aiLevel: null, timeControl: null, clock: null, clockRunningSince: null, initialFen: START, currentFen: START,
    pgn: '', result: '*', endReason: null, inviteCode: 'abc12345', drawOfferBy: null, rematchOfferBy: null, rematchDeclined: false, rematchGameId: null, createdAt: '', updatedAt: '', finishedAt: null, ...over,
  };
}

describe('resultText: причина отмены', () => {
  it('белые не сходили: я / соперник / наблюдатель', () => {
    expect(resultText(aborted(), 'w')).toEqual({ title: 'Партия отменена', detail: 'Вы не сделали первый ход за 30\u00a0секунд' });
    expect(resultText(aborted(), 'b').detail).toBe('Соперник не сделал первый ход за 30\u00a0секунд');
    expect(resultText(aborted(), null).detail).toBe('Белые не сделали первый ход за 30\u00a0секунд');
  });

  it('чёрные не сходили после первого хода белых', () => {
    const g = aborted({ currentFen: AFTER_E4 });
    expect(resultText(g, 'b').detail).toBe('Вы не сделали первый ход за 30\u00a0секунд');
    expect(resultText(g, 'w').detail).toBe('Соперник не сделал первый ход за 30\u00a0секунд');
    expect(resultText(g, null).detail).toBe('Чёрные не сделали первый ход за 30\u00a0секунд');
  });

  it('второй цвет свободен — отменено приглашение', () => {
    const g = aborted({ blackId: null, black: null });
    expect(resultText(g, 'w')).toEqual({ title: 'Партия отменена', detail: 'Приглашение больше не действует.' });
  });
});
