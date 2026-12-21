import { beforeEach, describe, expect, it } from 'vitest';
import { AI_GAME_KEY } from '@/features/ai/aiStore';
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

  it('находит незаконченную партию против ИИ', () => {
    localStorage.setItem(AI_GAME_KEY, JSON.stringify({ v: 1, level: 3, me: 'w', moves: ['e2e4', 'e7e5'] }));
    const saved = readSavedGames();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ mode: 'ai', href: '/ai', title: 'Против ИИ · Чародей', detail: '1 ход' });
  });
});
