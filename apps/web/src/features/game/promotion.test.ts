import { beforeEach, describe, expect, it } from 'vitest';
import { useSceneStore } from '@/components/scene/game/sceneStore';
import { DEFAULT_SETTINGS, SETTINGS_KEY, useSettings } from '@/features/settings/settingsStore';
import { choosePromotion } from './promotion';

const req = { from: 'g7', to: 'h8', color: 'w' as const };

describe('превращение пешки', () => {
  beforeEach(() => {
    useSettings.setState(DEFAULT_SETTINGS);
    useSceneStore.getState().reset();
  });

  it('открывает меню над клеткой и отдаёт выбранную фигуру', async () => {
    const choice = choosePromotion(req);
    expect(useSceneStore.getState().promotion).toEqual(req);
    useSceneStore.getState().answerPromotion('r');
    await expect(choice).resolves.toBe('r');
    expect(useSceneStore.getState().promotion).toBeNull();
  });

  it('клик мимо — отмена: null, меню закрыто', async () => {
    const choice = choosePromotion(req);
    useSceneStore.getState().answerPromotion(null);
    await expect(choice).resolves.toBeNull();
    expect(useSceneStore.getState().promotion).toBeNull();
  });

  it('сброс сцены и новый запрос отменяют висящее меню', async () => {
    const first = choosePromotion(req);
    const second = choosePromotion({ ...req, to: 'f8' });
    await expect(first).resolves.toBeNull();
    useSceneStore.getState().reset();
    await expect(second).resolves.toBeNull();
    expect(useSceneStore.getState().promotion).toBeNull();
  });

  it('«автоферзь» сразу даёт ферзя без меню', async () => {
    useSettings.getState().setAutoQueen(true);
    await expect(choosePromotion(req)).resolves.toBe('q');
    expect(useSceneStore.getState().promotion).toBeNull();
  });
});

describe('настройки', () => {
  it('«автоферзь» по умолчанию выключен и сохраняется в localStorage', () => {
    expect(DEFAULT_SETTINGS.autoQueen).toBe(false);
    useSettings.getState().setAutoQueen(true);
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!).state).toEqual({ showMoves: true, autoQueen: true });
  });
});
