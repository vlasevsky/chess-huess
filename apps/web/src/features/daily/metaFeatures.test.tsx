import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ALBUM, monsterByNo, useAlbumStore } from '@/features/album/albumStore';
import { BRAIN_PACKS, useBrainStore } from '@/features/shop/brainStore';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { LeftHud } from '@/components/layout/LeftHud';
import { DailyBonusModal } from './DailyBonusModal';
import { BONUS_MONSTERS, DAILY_BONUS_KEY, DAILY_REWARDS, localDateKey, useDailyBonusStore } from './dailyStore';
import { useDailyTasksStore } from '@/features/dailyTasks/dailyTasksStore';
import { TASK_DIFFICULTIES } from '@/features/dailyTasks/puzzlesDb';
import { useInventoryStore } from '@/features/inventory/inventoryStore';

afterEach(cleanup);

beforeEach(() => {
  localStorage.clear();
  useBrainStore.setState({ balance: 100, shopOpen: false });
  useDailyBonusStore.setState({ streakDay: 1, lastClaimDate: null, open: false, lastRewardText: null, lastMonster: null });
  useAlbumStore.setState({ owned: [], unseen: false, open: false });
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
  it('Дейли-бонус: День 1 начисляет +5 мозгов, повторно в тот же день не начисляет', () => {
    const day1 = new Date(2026, 11, 22, 12, 0, 0);
    expect(useDailyBonusStore.getState().canClaimToday(day1)).toBe(true);
    const msg = useDailyBonusStore.getState().claimToday(day1);
    expect(msg).toContain('+5');
    expect(useBrainStore.getState().balance).toBe(105);
    expect(useDailyBonusStore.getState().streakDay).toBe(2);
    expect(useDailyBonusStore.getState().claimToday(day1)).toBeNull();
    expect(useBrainStore.getState().balance).toBe(105);
  });

  it('Задачи дня: 1 выбор сложности в сутки, 1 подсказка и награда при решении', () => {
    const now = new Date(2026, 11, 22, 12, 0, 0);
    expect(useDailyTasksStore.getState().chooseDifficulty('medium', now)).toBe(true);
    expect(useDailyTasksStore.getState().chooseDifficulty('hard', now)).toBe(false);
    expect(useDailyTasksStore.getState().consumeHint(now)).toBe(true);
    expect(useDailyTasksStore.getState().consumeHint(now)).toBe(false);
    const reward = useDailyTasksStore.getState().markSolved(now);
    expect(reward).toBe(10);
    expect(useBrainStore.getState().balance).toBe(110);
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

  it('цены и награды CHE-179', () => {
    expect(DAILY_REWARDS.map((r) => r.brains)).toEqual([5, 5, 10, 10, 15, 15, 40]);
    for (const r of DAILY_REWARDS) expect(r.label).toBe(`+${r.brains} МОЗГОВ`);
    expect(TASK_DIFFICULTIES.map((d) => d.reward)).toEqual([5, 10, 20]);
    expect(BRAIN_PACKS.map((p) => [p.amount, p.priceLabel, p.badge])).toEqual([
      [200, '$1.99', undefined],
      [550, '$4.99', 'ХИТ!'],
      [1200, '$9.99', undefined],
    ]);
  });

  it('День 7: +40 мозгов и новый монстр, окно остаётся и показывает его; скины не меняются', () => {
    // Из 15 монстров бонуса не хватает одного: выпасть должен именно он.
    const missing = BONUS_MONSTERS[3]!.no;
    useAlbumStore.setState({ owned: BONUS_MONSTERS.map((m) => m.no).filter((no) => no !== missing) });
    useDailyBonusStore.setState({ streakDay: 7, open: true });
    render(<DailyBonusModal />);
    act(() => screen.getByRole('button', { name: 'ЗАБРАТЬ НАГРАДУ!' }).click());
    expect(useBrainStore.getState().balance).toBe(140);
    expect(useAlbumStore.getState().owned).toContain(missing);
    expect(screen.getByRole('status').textContent).toContain(monsterByNo(missing)!.name);
    expect(useInventoryStore.getState().ownedBoards).toEqual(['cyan']);
    expect(useDailyBonusStore.getState().streakDay).toBe(1);
    act(() => screen.getByRole('button', { name: 'ЗАКРЫТЬ' }).click());
    expect(screen.queryByTestId('daily-bonus-modal')).toBeNull();
  });

  it('День 7: монстры за победы над ИИ не выпадают, при собранных 15 — только мозги', () => {
    expect(BONUS_MONSTERS).toHaveLength(15);
    expect(ALBUM.filter((m) => !BONUS_MONSTERS.includes(m)).map((m) => m.no).sort()).toEqual([4, 5, 6, 7, 8]);
    const owned = BONUS_MONSTERS.map((m) => m.no);
    useAlbumStore.setState({ owned });
    useDailyBonusStore.setState({ streakDay: 7 });
    expect(useDailyBonusStore.getState().claimToday()).toBe('Начислено +40 мозгов!');
    expect(useBrainStore.getState().balance).toBe(140);
    expect(useAlbumStore.getState().owned).toEqual(owned);
    expect(useDailyBonusStore.getState().lastMonster).toBeNull();
  });

  it('✕ в обычный день начисляет и закрывает', () => {
    useDailyBonusStore.setState({ open: true });
    render(<DailyBonusModal />);
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    expect(useBrainStore.getState().balance).toBe(105);
    expect(screen.queryByTestId('daily-bonus-modal')).toBeNull();
  });

  it('Панель слева скрыта только во время партии', () => {
    const { rerender } = render(<LeftHud playing />);
    expect(screen.queryByTestId('hud-daily-btn')).toBeNull();
    rerender(<LeftHud />);
    expect(screen.getByTestId('hud-daily-btn')).toBeTruthy();
  });
});
