import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useBrainStore } from '@/features/shop/brainStore';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { LeftHud } from '@/components/layout/LeftHud';
import { DailyBonusModal } from './DailyBonusModal';
import { DAILY_BONUS_KEY, localDateKey, useDailyBonusStore } from './dailyStore';
import { useDailyTasksStore } from '@/features/dailyTasks/dailyTasksStore';
import { useInventoryStore } from '@/features/inventory/inventoryStore';

afterEach(cleanup);

beforeEach(() => {
  localStorage.clear();
  useBrainStore.setState({ balance: 100, shopOpen: false });
  useDailyBonusStore.setState({ streakDay: 1, lastClaimDate: null, open: false, lastRewardText: null });
  useDailyTasksStore.setState({ date: null, chosenDifficulty: null, solved: false, hintUsed: false, modalOpen: false });
  useInventoryStore.setState({
    board: 'cyan',
    pieces: 'fluffy',
    background: 'light',
    ownedBoards: ['cyan'],
    ownedPieces: ['fluffy'],
    ownedBackgrounds: ['light'],
    open: false,
  });
});

describe('Мета-фичи: Дейли-бонус, Задачи дня, Инвентарь', () => {
  it('Дейли-бонус: День 1 начисляет +10 мозгов, повторно в тот же день не начисляет', () => {
    const day1 = new Date(2026, 11, 22, 12, 0, 0);
    expect(useDailyBonusStore.getState().canClaimToday(day1)).toBe(true);
    const msg = useDailyBonusStore.getState().claimToday(day1);
    expect(msg).toContain('+10');
    expect(useBrainStore.getState().balance).toBe(110);
    expect(useDailyBonusStore.getState().streakDay).toBe(2);
    expect(useDailyBonusStore.getState().claimToday(day1)).toBeNull();
    expect(useBrainStore.getState().balance).toBe(110);
  });

  it('Задачи дня: 1 выбор сложности в сутки, 1 подсказка и награда при решении', () => {
    const now = new Date(2026, 11, 22, 12, 0, 0);
    expect(useDailyTasksStore.getState().chooseDifficulty('medium', now)).toBe(true);
    expect(useDailyTasksStore.getState().chooseDifficulty('hard', now)).toBe(false);
    expect(useDailyTasksStore.getState().consumeHint(now)).toBe(true);
    expect(useDailyTasksStore.getState().consumeHint(now)).toBe(false);
    const reward = useDailyTasksStore.getState().markSolved(now);
    expect(reward).toBe(50);
    expect(useBrainStore.getState().balance).toBe(150);
    expect(useDailyTasksStore.getState().markSolved(now)).toBe(0);
  });

  it('Инвентарь: покупка платного скина списывает мозги и применяет скин; при нехватке — need_brains', () => {
    expect(useInventoryStore.getState().buyAndEquip('board', 'classic')).toBe('need_brains');
    useBrainStore.getState().addBrains(100); // итого 200
    expect(useInventoryStore.getState().buyAndEquip('board', 'classic')).toBe('ok');
    expect(useBrainStore.getState().balance).toBe(50);
    expect(useInventoryStore.getState().board).toBe('classic');
    expect(document.documentElement.dataset.boardSkin).toBe('classic');
  });

  it('награда, забранная в другой вкладке, здесь второй раз не выдаётся', async () => {
    const claimed = JSON.stringify({ state: { streakDay: 2, lastClaimDate: localDateKey() }, version: 1 });
    localStorage.setItem(DAILY_BONUS_KEY, claimed);
    window.dispatchEvent(new StorageEvent('storage', { key: DAILY_BONUS_KEY, newValue: claimed }));
    await Promise.resolve();
    expect(useDailyBonusStore.getState().claimToday()).toBeNull();
    expect(useBrainStore.getState().balance).toBe(100);
  });

  it('День 7: после кнопки окно показывает открытый скин; ✕ в обычный день начисляет и закрывает', () => {
    useDailyBonusStore.setState({ streakDay: 7, open: true });
    render(<DailyBonusModal />);
    act(() => screen.getByRole('button', { name: 'ЗАБРАТЬ НАГРАДУ!' }).click());
    expect(screen.getByRole('status').textContent).toContain('Открыт редкий скин');
    act(() => screen.getByRole('button', { name: 'ЗАКРЫТЬ' }).click());
    expect(screen.queryByTestId('daily-bonus-modal')).toBeNull();

    act(() => useDailyBonusStore.setState({ streakDay: 1, lastClaimDate: null, open: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    expect(useBrainStore.getState().balance).toBe(110);
    expect(screen.queryByTestId('daily-bonus-modal')).toBeNull();
  });

  it('Панель слева скрыта только во время партии', () => {
    const { rerender } = render(<LeftHud playing />);
    expect(screen.queryByTestId('hud-daily-btn')).toBeNull();
    rerender(<LeftHud />);
    expect(screen.getByTestId('hud-daily-btn')).toBeTruthy();
  });
});
