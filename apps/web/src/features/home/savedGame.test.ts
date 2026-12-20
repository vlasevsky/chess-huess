import { beforeEach, describe, expect, it } from 'vitest';
import { AI_GAME_KEY } from '@/features/ai/aiStore';
import { LOCAL_GAME_KEY } from '@/features/local/localStore';
import { readSavedGames } from './savedGame';

beforeEach(() => {
  localStorage.clear();
});

describe('readSavedGames (CHE-111)', () => {
  it('возвращает пустой список, если сохранений нет или 0 ходов', () => {
    expect(readSavedGames()).toEqual([]);
    localStorage.setItem(AI_GAME_KEY, JSON.stringify({ v: 1, level: 2, me: 'w', moves: [] }));
    expect(readSavedGames()).toEqual([]);
  });

  it('находит незаконченные партии против ИИ и на одном экране', () => {
    localStorage.setItem(AI_GAME_KEY, JSON.stringify({ v: 1, level: 3, me: 'w', moves: ['e2e4', 'e7e5'] }));
    localStorage.setItem(LOCAL_GAME_KEY, JSON.stringify({ v: 1, preset: '5+0', moves: ['d2d4', 'd7d5', 'c2c4'] }));
    const saved = readSavedGames();
    expect(saved).toHaveLength(2);
    expect(saved[0]).toMatchObject({ mode: 'ai', href: '/ai', title: 'Против ИИ · Чародей', detail: '1 ход' });
    expect(saved[1]).toMatchObject({ mode: 'local', href: '/local', title: 'На одном экране', detail: '2 хода' });
  });
});
