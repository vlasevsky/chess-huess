import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, useSettings } from '@/features/settings/settingsStore';
import { ChessBoard } from './ChessBoard';
import { useBoardStore } from './game/boardStore';

beforeEach(() => {
  localStorage.clear();
  useSettings.getState().setSettings(DEFAULT_SETTINGS);
  useBoardStore.getState().reset();
});

afterEach(() => {
  useSettings.getState().setReduceMotion(false);
  vi.restoreAllMocks();
});

describe('CHE-286: уменьшение анимаций и сохранение звука', () => {
  it('применение общих настроек сохраняет локальные настройки движения и звука', () => {
    const settings = useSettings.getState();
    settings.setReduceMotion(true);
    settings.setSound(false);
    settings.setSettings({ showMoves: false, autoQueen: true, premoves: false });
    expect(useSettings.getState()).toMatchObject({ showMoves: false, reduceMotion: true, sound: false });
    expect(document.documentElement.dataset.reduceMotion).toBe('true');
  });

  it('включение reduceMotion выставляет data-reduce-motion, не меняет звук и отключает частицы/WAAPI', () => {
    const animate = vi.fn(() => ({ cancel: vi.fn() }));
    Element.prototype.animate = animate as unknown as typeof Element.prototype.animate;

    useSettings.getState().setSound(true);
    useSettings.getState().setReduceMotion(true);
    expect(document.documentElement.dataset.reduceMotion).toBe('true');
    expect(useSettings.getState().sound).toBe(true);

    const { container } = render(<ChessBoard />);
    act(() => {
      useBoardStore.getState().playMove(['e2e4', 'e4']);
      useBoardStore.getState().playMove(['d7d5', 'd5']);
      useBoardStore.getState().playMove(['e4d5', 'exd5']);
    });

    // Нет частиц/искр, нет зависшей исчезающей фигуры, нет WAAPI-тряски.
    expect(container.querySelector('.cb-fx')).toBeNull();
    expect(container.querySelector('.cb-piece.vanishing')).toBeNull();
    expect(animate).not.toHaveBeenCalled();

    // Выключение снимает атрибут, не трогает звук и снова включает VFX при взятии.
    act(() => useSettings.getState().setReduceMotion(false));
    expect(document.documentElement.dataset.reduceMotion).toBeUndefined();
    expect(useSettings.getState().sound).toBe(true);
    act(() => {
      useBoardStore.getState().playMove(['d8d5', 'Qxd5']);
    });
    expect(container.querySelector('.cb-fx')).not.toBeNull();
    expect(container.querySelector('.cb-piece.vanishing')).not.toBeNull();
    expect(animate).toHaveBeenCalled();
  });

  it('CHE-283: переключение посреди партии не проигрывает прошлый ход заново', () => {
    const animate = vi.fn(() => ({ cancel: vi.fn() }));
    Element.prototype.animate = animate as unknown as typeof Element.prototype.animate;
    useSettings.getState().setReduceMotion(true);
    const { container } = render(<ChessBoard />);
    act(() => {
      useBoardStore.getState().playMove(['e2e4', 'e4']);
      useBoardStore.getState().playMove(['d7d5', 'd5']);
      useBoardStore.getState().playMove(['e4d5', 'exd5']);
    });
    act(() => useSettings.getState().setReduceMotion(false));
    expect(container.querySelector('.cb-fx')).toBeNull();
    expect(container.querySelector('.cb-piece.vanishing')).toBeNull();
    expect(animate).not.toHaveBeenCalled();
    expect(useBoardStore.getState().lastMove).toEqual(['e4', 'd5']);
  });
});
