import { API_ERROR_CODES, type Game } from '@chess/contract';
import { describe, expect, it } from 'vitest';
import { linkError, resultText } from './texts';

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

  it('второй цвет свободен — своё приглашение: отменил сам или вышел срок (CHE-288)', () => {
    const invite = (updatedAt: string) =>
      resultText(aborted({ blackId: null, black: null, createdAt: '2026-01-01T10:00:00Z', updatedAt }), 'w').title;
    expect(invite('2026-01-01T10:05:00Z')).toBe('Приглашение отменено');
    expect(invite('2026-01-02T09:59:59.999Z')).toBe('Приглашение отменено');
    expect(invite('2026-01-02T10:00:00Z')).toBe('Приглашение устарело');
  });
});

describe('linkError: почему ссылка не открылась (CHE-288)', () => {
  it('у каждой причины свой заголовок', () => {
    const codes = ['expired', 'cancelled', 'aborted', 'already_full', 'foreign_game', 'not_found', 'session_expired', 'network', 'too_many_requests'];
    expect(new Set(codes.map((c) => linkError(c).title)).size).toBe(codes.length);
  });

  it('технический код на экран не попадает, повтор — только где он поможет', () => {
    for (const c of [...API_ERROR_CODES, 'internal_error', 'expired', 'cancelled', 'aborted', 'network', null])
      expect(linkError(c).title + linkError(c).text).not.toMatch(/[a-z]/i);
    expect(linkError('internal_error').retry && linkError('network').retry).toBe(true);
    for (const c of ['expired', 'cancelled', 'already_full', 'not_found']) expect(linkError(c).retry).toBeUndefined();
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
