import { beforeEach, describe, expect, it } from 'vitest';
import { useBoardStore } from '@/components/board/game/boardStore';
import { DEFAULT_SETTINGS, SETTINGS_KEY, useSettings } from '@/features/settings/settingsStore';
import { choosePromotion } from './promotion';

const req = { from: 'g7', to: 'h8', color: 'w' as const };

describe('превращение пешки', () => {
  beforeEach(() => {
    useSettings.setState({ ...DEFAULT_SETTINGS, autoQueen: false });
    useBoardStore.getState().reset();
  });

  it('открывает меню над клеткой и отдаёт выбранную фигуру', async () => {
    const choice = choosePromotion(req);
    expect(useBoardStore.getState().promotion).toEqual(req);
    useBoardStore.getState().answerPromotion('r');
    await expect(choice).resolves.toBe('r');
    expect(useBoardStore.getState().promotion).toBeNull();
  });

  it('клик мимо — отмена: null, меню закрыто', async () => {
    const choice = choosePromotion(req);
    useBoardStore.getState().answerPromotion(null);
    await expect(choice).resolves.toBeNull();
    expect(useBoardStore.getState().promotion).toBeNull();
  });

  it('сброс сцены и новый запрос отменяют висящее меню', async () => {
    const first = choosePromotion(req);
    const second = choosePromotion({ ...req, to: 'f8' });
    await expect(first).resolves.toBeNull();
    useBoardStore.getState().reset();
    await expect(second).resolves.toBeNull();
    expect(useBoardStore.getState().promotion).toBeNull();
  });

  it('«автоферзь» сразу даёт ферзя без меню', async () => {
    useSettings.getState().setAutoQueen(true);
    await expect(choosePromotion(req)).resolves.toBe('q');
    expect(useBoardStore.getState().promotion).toBeNull();
  });
});

describe('настройки', () => {
  it('автоферзь выключен, предходы включены по умолчанию и сохраняются в localStorage', () => {
    expect(DEFAULT_SETTINGS.autoQueen).toBe(false);
    expect(DEFAULT_SETTINGS.premoves).toBe(true);
    useSettings.getState().setAutoQueen(true);
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!).state).toEqual({
      showMoves: true,
      autoQueen: true,
      premoves: true,
      notation: 'figurine',
      showCoords: true,
      pieceSet: 'master-hall',
      sound: true,
      reduceMotion: false,
    });
  });
});
