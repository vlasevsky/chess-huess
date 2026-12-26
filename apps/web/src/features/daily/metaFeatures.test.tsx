import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { monsterByNo, SECRET_MONSTERS, useAlbumStore } from '@/features/album/albumStore';
import { BRAIN_PACKS, useBrainStore } from '@/features/shop/brainStore';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { LeftHud } from '@/components/layout/LeftHud';
import { DailyBonusModal } from './DailyBonusModal';
import { DAILY_BONUS_KEY, DAILY_REWARDS, localDateKey, useDailyBonusStore } from './dailyStore';
import { useDailyTasksStore } from '@/features/dailyTasks/dailyTasksStore';
import { TASK_DIFFICULTIES } from '@/features/dailyTasks/puzzlesDb';
import { useInventoryStore } from '@/features/inventory/inventoryStore';

afterEach(cleanup);

beforeEach(() => {
  localStorage.clear();
  useBrainStore.setState({ balance: 100, shopOpen: false });
  useDailyBonusStore.setState({ streakDay: 1, lastClaimDate: null, open: false, lastRewardText: null, toastText: null, lastMonster: null });
  useAlbumStore.setState({ owned: [1], unseen: false, open: false });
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
    useBrainStore.setState({ balance: 49 });
    expect(useInventoryStore.getState().buyAndEquip('board', 'classic')).toBe('need_brains');
    useBrainStore.getState().addBrains(51); // итого 100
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

  it('день 3 показывает ту же банку, что день 4 (CHE-210)', () => {
    useDailyBonusStore.setState({ streakDay: 3, open: true });
    render(<DailyBonusModal />);
    const art = (day: number) => screen.getByTestId(`daily-day-${day}`).querySelector('img')?.getAttribute('src');
    expect(art(4)).toBe('/assets/theme/daily/brain-4.webp');
    expect(art(3)).toBe(art(4));
  });

  it('цены и награды CHE-179, CHE-215 (день 6 — 20), CHE-242', () => {
    expect(DAILY_REWARDS.map((r) => r.brains)).toEqual([5, 5, 10, 10, 15, 20, 40]);
    for (const r of DAILY_REWARDS) expect(r.label).toBe(`+${r.brains} МОЗГОВ`);
    expect(TASK_DIFFICULTIES.map((d) => d.reward)).toEqual([5, 10, 20]);
    expect(BRAIN_PACKS.map((p) => [p.amount, p.priceLabel, p.badge])).toEqual([
      [100, '$1.99', undefined],
      [300, '$4.99', 'ХИТ!'],
      [600, '$9.99', undefined],
    ]);
  });

  it('День 7: +40 мозгов и новый монстр, окно остаётся и показывает его; скины не меняются', () => {
    // Из секретных монстров не хватает одного: выпасть должен именно он.
    const missing = SECRET_MONSTERS[3]!.no;
    useAlbumStore.setState({ owned: [1, ...SECRET_MONSTERS.map((m) => m.no).filter((no) => no !== missing)] });
    useDailyBonusStore.setState({ streakDay: 7, open: true });
    render(<DailyBonusModal />);
    act(() => screen.getByRole('button', { name: 'Забрать награду' }).click());
    expect(useBrainStore.getState().balance).toBe(140);
    expect(useAlbumStore.getState().owned).toContain(missing);
    expect(screen.getByRole('status').textContent).toBe('Получено +40 мозгов');
    expect(screen.getByTestId('album-new').textContent).toContain(monsterByNo(missing)!.name);
    expect(useAlbumStore.getState().unseen).toBe(true);
    expect(useInventoryStore.getState().ownedBoards).toEqual(['cyan']);
    expect(useDailyBonusStore.getState().streakDay).toBe(1);
    // Второе нажатие двойного щелчка монстра не прячет.
    act(() => screen.getByText('Закрыть').click());
    expect(screen.getByTestId('album-new')).toBeTruthy();
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
    act(() => screen.getByText('Закрыть').click());
    vi.restoreAllMocks();
    expect(screen.queryByTestId('daily-bonus-modal')).toBeNull();
  });

  it('День 7: плашка нового монстра открывает альбом поверх подарка', () => {
    useDailyBonusStore.setState({ streakDay: 7, open: true });
    render(<DailyBonusModal />);
    act(() => screen.getByRole('button', { name: 'Забрать награду' }).click());
    act(() => screen.getByTestId('album-new').click());
    expect(useDailyBonusStore.getState().open).toBe(true);
    expect(useAlbumStore.getState().open).toBe(true);
  });

  it('День 7: все секретные найдены — только мозги, монстра не обещает', () => {
    const owned = [1, ...SECRET_MONSTERS.map((m) => m.no)];
    useAlbumStore.setState({ owned });
    useDailyBonusStore.setState({ streakDay: 7, open: true });
    render(<DailyBonusModal />);
    expect(screen.queryByText(/МОНСТР/)).toBeNull();
    act(() => void useDailyBonusStore.getState().claimToday());
    expect(screen.getByRole('status').textContent).toBe('Получено +40 мозгов');
    expect(useBrainStore.getState().balance).toBe(140);
    expect(useAlbumStore.getState().owned).toEqual(owned);
    expect(useDailyBonusStore.getState().lastMonster).toBeNull();
  });

  it('✕, Escape и клик по фону показывают пояснение до действия, начисляют ровно 1 раз и выводят «Получено +N мозгов» (CHE-294)', () => {
    useDailyBonusStore.setState({ open: true });
    render(<LeftHud />);
    expect(screen.getByText('Подарок начислится и при закрытии')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByTestId('daily-bonus-modal'), { key: 'Escape' });
    expect(useBrainStore.getState().balance).toBe(105);
    expect(screen.queryByTestId('daily-bonus-modal')).toBeNull();
    expect(screen.getByTestId('daily-hud-toast')).toHaveTextContent('Получено +5 мозгов');

    // Повторное открытие и закрытие по фону в тот же день не дублируют награду.
    act(() => useDailyBonusStore.getState().setOpen(true));
    expect(screen.queryByText('Подарок начислится и при закрытии')).toBeNull();
    const backdrop = screen.getByTestId('daily-bonus-modal').parentElement!;
    fireEvent.pointerDown(backdrop);
    fireEvent.click(backdrop);
    expect(screen.queryByTestId('daily-bonus-modal')).toBeNull();
    expect(useBrainStore.getState().balance).toBe(105);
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

  it('Кнопки панели подписаны «Подарок дня», «Задача дня», «Скины»', () => {
    render(<LeftHud />);
    const gift = screen.getByRole('button', { name: 'Подарок дня' });
    const task = screen.getByRole('button', { name: 'Задача дня' });
    expect(gift.querySelector('.hud-icon-lbl')?.textContent).toBe('Подарок дня');
    expect(task.querySelector('.hud-icon-lbl')?.textContent).toBe('Задача дня');
    expect(screen.getByText('Скины')).toBeTruthy();
  });
});
