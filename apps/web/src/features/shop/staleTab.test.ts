import { beforeEach, describe, expect, it } from 'vitest';
import { ALBUM_REWARDS_KEY, useAlbumRewards } from '@/features/album/albumRewards';
import { ALBUM_KEY, unlockSecretMonster, useAlbumStore } from '@/features/album/albumStore';
import { DAILY_BONUS_KEY, localDateKey, useDailyBonusStore } from '@/features/daily/dailyStore';
import { DAILY_TASKS_KEY, useDailyTasksStore } from '@/features/dailyTasks/dailyTasksStore';
import { BRAINS_KEY, useBrainStore } from './brainStore';

/** Запись соседней вкладки, про которую событие `storage` ещё не пришло (CHE-265). */
const otherTab = (key: string, state: object, version = 1) => localStorage.setItem(key, JSON.stringify({ state, version }));
const saved = () => JSON.parse(localStorage.getItem(BRAINS_KEY)!).state.balance;
const wallet = (balance: number) => otherTab(BRAINS_KEY, { balance, testGranted: 0, testUnknown: false }, 0);

beforeEach(() => {
  localStorage.clear();
  useBrainStore.setState({ balance: 100, testGranted: 0, testUnknown: false });
  useAlbumStore.setState({ owned: [1], unseen: false });
  useAlbumRewards.setState({ claimed: [], queue: [] });
  useDailyBonusStore.setState({ streakDay: 1, lastClaimDate: null });
  useDailyTasksStore.setState({ date: null, chosenDifficulty: null, solved: false, hintUsed: false });
});

describe('вкладка с устаревшим состоянием', () => {
  it('начисление и списание идут от последнего баланса', () => {
    wallet(30);
    useBrainStore.getState().addBrains(5);
    expect(saved()).toBe(35);
    wallet(10);
    expect(useBrainStore.getState().spendBrains(50)).toBe(false);
    expect(saved()).toBe(10);
  });

  it('подарок дня выдаётся один раз', () => {
    otherTab(DAILY_BONUS_KEY, { streakDay: 2, lastClaimDate: localDateKey() });
    wallet(105);
    expect(useDailyBonusStore.getState().claimToday()).toBeNull();
    expect(saved()).toBe(105);
  });

  it('задача дня: вторую сложность не выбрать, вторую награду не получить', () => {
    const today = { date: localDateKey(), chosenDifficulty: 'easy', solved: true, hintUsed: false };
    otherTab(DAILY_TASKS_KEY, today);
    expect(useDailyTasksStore.getState().chooseDifficulty('hard')).toBe(false);
    useDailyTasksStore.setState({ ...today, chosenDifficulty: 'easy', solved: false });
    otherTab(DAILY_TASKS_KEY, today);
    expect(useDailyTasksStore.getState().markSolved()).toBe(0);
    expect(saved()).toBe(100);
  });

  it('награда альбома и монстры соседней вкладки не теряются и не повторяются', () => {
    otherTab(ALBUM_KEY, { owned: [1, 2, 3, 9], unseen: true });
    const monster = unlockSecretMonster()!;
    expect([2, 3, 9]).not.toContain(monster.no);
    expect(useAlbumStore.getState().owned).toEqual([1, 2, 3, 9, monster.no]);
    otherTab(ALBUM_REWARDS_KEY, { claimed: [5], queue: [] });
    useAlbumRewards.getState().claimDue();
    expect(saved()).toBe(100);
  });

  it('вкладка из кэша «назад» перечитывает баланс раньше, чем что-нибудь запишет', () => {
    wallet(20);
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    useBrainStore.getState().setShopOpen(true);
    expect(saved()).toBe(20);
    useBrainStore.getState().setShopOpen(false);
  });
});
