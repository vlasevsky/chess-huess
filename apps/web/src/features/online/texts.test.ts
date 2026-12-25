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

describe('resultText: чем кончилась партия (CHE-287)', () => {
  const over = (result: Game['result'], endReason: Game['endReason']) => aborted({ status: 'finished', result, endReason });

  it.each([
    ['1-0', 'checkmate', 'Мат', 'Мат', 'Мат'],
    ['1-0', 'resign', 'Соперник сдался', 'Вы сдались', 'Чёрные сдались'],
    // Ушёл и не вернулся — партию заканчивают часы: отдельной причины «нет связи» у сервера нет (контракт §4).
    ['1-0', 'timeout', 'У соперника вышло время', 'У вас вышло время', 'У чёрных вышло время'],
    ['1/2-1/2', 'stalemate', 'Пат', 'Пат', 'Пат'],
    ['1/2-1/2', 'agreement', 'По согласию', 'По согласию', 'По согласию'],
    ['1/2-1/2', 'timeout', 'Время вышло', 'Время вышло', 'Время вышло'],
    ['1/2-1/2', 'insufficient_material', 'Недостаточно материала', 'Недостаточно материала', 'Недостаточно материала'],
  ] as const)('%s, %s', (result, reason, white, black, viewer) => {
    const g = over(result, reason);
    expect(resultText(g, 'w').detail).toBe(white);
    expect(resultText(g, 'b').detail).toBe(black);
    expect(resultText(g, null).detail).toBe(viewer);
  });

  it('заголовок — от лица игрока', () => {
    const g = over('0-1', 'checkmate');
    expect([resultText(g, 'w').title, resultText(g, 'b').title, resultText(g, null).title]).toEqual(['Вы проиграли', 'Вы победили', 'Победили чёрные']);
    expect(resultText(over('1/2-1/2', 'stalemate'), 'w').title).toBe('Ничья');
  });
});
