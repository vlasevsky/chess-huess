import { beforeEach, describe, expect, it } from 'vitest';
import { getLastGameSnapshot, LAST_GAME_KEY, readLastGame, saveLastGame } from './lastGame';

beforeEach(() => {
  localStorage.clear();
});

describe('lastGame (CHE-90)', () => {
  it('сохраняет и читает итог последней сыгранной партии', () => {
    expect(readLastGame()).toBeNull();
    saveLastGame({
      mode: 'ai',
      href: '/ai',
      title: 'Против ИИ · Подмастерье',
      result: '1-0',
      resultLabel: 'Победа! · Мат',
      movesMeta: '12 ходов',
    });
    const saved = readLastGame();
    expect(saved).toMatchObject({
      mode: 'ai',
      href: '/ai',
      title: 'Против ИИ · Подмастерье',
      resultLabel: 'Победа! · Мат',
    });
    expect(getLastGameSnapshot()).toEqual(saved);
    expect(localStorage.getItem(LAST_GAME_KEY)).not.toBeNull();
  });
});
