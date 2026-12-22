import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { AI_LEVELS } from '@chess/contract';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LeftHud } from '@/components/layout/LeftHud';
import { useAiStore } from '@/features/ai/aiStore';
import { AI_LEVEL_MONSTER, ALBUM, ALBUM_KEY, monsterImage, useAlbumStore } from './albumStore';

afterEach(cleanup);
beforeEach(() => {
  localStorage.clear();
  useAlbumStore.setState({ owned: [], unseen: false, open: false });
  useAiStore.getState().toSetup();
});

/** Детский мат белыми: игрок за белых выигрывает у ИИ уровня `level`. */
function winVsAi(level: (typeof AI_LEVELS)[number]) {
  const ai = useAiStore.getState();
  ai.setLevel(level);
  ai.setColorChoice('w');
  ai.setPreset('none');
  ai.start();
  for (const uci of ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7']) useAiStore.getState().move(uci);
}

describe('Альбом монстров (CHE-171)', () => {
  it('20 монстров с номерами 1–20, у каждого есть картинка', () => {
    // Порядок карточек — по номеру (CHE-181).
    expect(ALBUM.map((m) => m.no)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    for (const m of ALBUM) expect(existsSync(join(process.cwd(), 'public', monsterImage(m.no))), m.name).toBe(true);
  });

  it('пять уровней ИИ дают пять разных монстров', () => {
    expect(new Set(AI_LEVELS.map((l) => AI_LEVEL_MONSTER[l])).size).toBe(5);
  });

  it('победа над ИИ выдаёт монстра один раз', () => {
    winVsAi(2);
    expect(useAiStore.getState().result).toBe('1-0');
    expect(useAiStore.getState().newMonster).toBe(5);
    expect(useAlbumStore.getState().owned).toEqual([5]);
    winVsAi(2);
    expect(useAiStore.getState().newMonster).toBeNull();
    winVsAi(5);
    expect(useAlbumStore.getState().owned).toEqual([5, 8]);
    expect(JSON.parse(localStorage.getItem(ALBUM_KEY)!).state.owned).toEqual([5, 8]);
  });

  it('Рожок открыт сразу, старые коллекции его получают и ничего не теряют (CHE-181)', async () => {
    expect(useAlbumStore.getInitialState().owned).toEqual([1]);
    localStorage.setItem(ALBUM_KEY, JSON.stringify({ state: { owned: [5, 8], unseen: true }, version: 1 }));
    await useAlbumStore.persist.rehydrate();
    expect(useAlbumStore.getState()).toMatchObject({ owned: [1, 5, 8], unseen: true });
  });

  it('поражение монстра не даёт', () => {
    useAiStore.getState().setColorChoice('w');
    useAiStore.getState().start();
    useAiStore.getState().resign();
    expect(useAlbumStore.getState().owned).toEqual([]);
    expect(useAiStore.getState().newMonster).toBeNull();
  });

  it('кнопка открывает альбом и снимает точку; полученные открыты, остальные под вопросом', () => {
    useAlbumStore.setState({ owned: [4, 8], unseen: true });
    render(<LeftHud />);
    expect(screen.getByLabelText('Новый монстр')).toBeTruthy();
    act(() => screen.getByTestId('hud-album-btn').click());
    expect(screen.queryByLabelText('Новый монстр')).toBeNull();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('10');
    expect(screen.getByRole('img', { name: 'Собрано: 2 / 20 • Осталось найти: 18' })).toBeTruthy();
    expect(screen.getAllByAltText('Ещё не найден')).toHaveLength(18);
    const header = document.querySelector('.album-head img')!.getAttribute('src')!;
    expect(existsSync(join(process.cwd(), 'public', header))).toBe(true);
    expect(screen.getByTestId('album-8').querySelector('img')!.getAttribute('src')).toBe(monsterImage(8));
    fireEvent.keyDown(screen.getByTestId('album-modal'), { key: 'Escape' });
    expect(screen.queryByTestId('album-modal')).toBeNull();
  });
});
